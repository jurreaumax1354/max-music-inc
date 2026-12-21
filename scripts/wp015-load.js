import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { performance } from 'node:perf_hooks';
import { randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';
import { client, operatorClients, workflow } from '../support/enterprise-rehearsal.js';

const scratch=mkdtempSync(join(tmpdir(),'wp015-load-')), root=join(scratch,'root');
const child=spawn(process.execPath,['scripts/enterprise-local.js'],{env:{...process.env,
  NODE_ENV:'test',PORT:'0',MAX_MUSIC_ENTERPRISE_DIR:root},stdio:['ignore','pipe','inherit']});
const exited=once(child,'exit');
try {
  const [log]=await Promise.race([once(child.stdout,'data'),exited.then(()=>{throw Error('Service startup failed');})]);
  const base='http://127.0.0.1:'+JSON.parse(log).port;
  const keys=JSON.parse(readFileSync(join(root,'authority.json'),'utf8'));
  const {operator,call}=operatorClients(base,keys);
  const fixture=await workflow(call)();
  const roles=['artist','label','icv','producer','editor','finance','sponsor'];
  const clients=await Promise.all(roles.map(operator));
  const listeners=Array.from({length:3},()=>client(base));
  const headers=[];
  for(const [i,listener] of listeners.entries()){
    const response=await listener('/listen/action',{action:'create',name:'load-'+i,password:randomUUID()});
    assert.equal(response.status,200);
    const {body:state}=await listener('/listen/state');
    assert.equal((await listener('/listen/action',{action:'usage-consent',enabled:true},state.csrf)).status,200);
    headers.push({Cookie:response.cookie,Range:'bytes=0-11000'});
  }
  const rss=()=>Number(readFileSync('/proc/'+child.pid+'/status','utf8').match(/^VmRSS:\s+(\d+)/m)[1]);
  const beforeKiB=rss(), began=performance.now(), samples={};
  let peakKiB=beforeKiB, errors=0, conflicts=0;
  async function time(name,operation){
    const start=performance.now();
    try {await operation();}
    catch(e){errors++;throw e;}
    finally{(samples[name]??=[]).push(performance.now()-start);peakKiB=Math.max(peakKiB,rss());}
  }
  async function mutate(role,op,input) {
    for(let i=0;i<12;i++){
      try{return await call(role,op,input);}
      catch(error){
        if(!error.message.endsWith('REVISION_CONFLICT')||i===11)throw error;
        conflicts++;
      }
    }
  }
  const groups=await Promise.allSettled([
    ...clients.map((operator,i)=>(async()=>{
      for(let j=0;j<15;j++)await time(roles[i]+' state',async()=>assert.equal((await operator('/enterprise/state')).status,200));
    })()),
    ...listeners.map((listener,i)=>(async()=>{
      for(let j=0;j<15;j++){
        await time('listener state',async()=>assert.equal((await listener('/listen/state')).status,200));
        await time('catalog search',async()=>assert.equal((await listener('/listen/discover?q=Afterglow')).body.releases.length,1));
        await time('preview and usage',async()=>{
          const response=await fetch(base+'/listen/audio?id='+fixture.candidate.assets[0].id,{headers:headers[i]});
          assert.equal(response.status,206);assert.equal((await response.arrayBuffer()).byteLength,11001);
        });
      }
    })()),
    (async()=>{for(let j=0;j<8;j++)await time('studio stage',()=>call('producer','stageView',{stage:fixture.stage.id}));})(),
    (async()=>{
      for(let i=0;i<3;i++){
        await time('artist claims',()=>mutate('artist','claim',{subject:fixture.candidate.release,evidence:'Load fixture evidence '+i}));
        await time('label claims',()=>mutate('label','claim',{subject:fixture.candidate.release,evidence:'Load fixture evidence '+i}));
        let job;
        await time('Studio assignment',async()=>{job=await mutate('producer','assign',{project:fixture.project.id,qualification:fixture.q.id});});
        await time('ICV evaluation',async()=>assert((await mutate('icv','tool',{job:job.id,tool:'metadata-v1'})).valid));
        await time('catalog replay',async()=>assert.equal((await mutate('editor','admit',
          {deliverable:fixture.handoff.id,pin:fixture.handoff.pin})).id,fixture.candidate.id));
      }
    })(),
  ]);
  for(const group of groups)if(group.status==='rejected')throw group.reason;
  const elapsedMs=performance.now()-began;
  const operationCount=Object.values(samples).reduce((sum,rows)=>sum+rows.length,0);
  const p=(rows,qu)=>Number(rows.toSorted((a,b)=>a-b)[Math.ceil(qu*rows.length)-1].toFixed(2));
  const usage=await call('finance','reconcileOps',{});
  assert.equal(usage.usageCount,3);
  assert(usage.reconciled);
  const reconciled=await call('finance','statement',{agreement:fixture.agreement.id,candidate:fixture.candidate.id});
  assert.equal(reconciled.units,3);
  await call('reviewer','closeStatement',{statement:reconciled.id});
  console.log(JSON.stringify({node:process.version,elapsedMs:Math.round(elapsedMs),operationCount,errors,revisionRetries:conflicts,
    operationsPerSecond:Number((operationCount*1000/elapsedMs).toFixed(1)),rssKiB:{before:beforeKiB,peak:peakKiB,after:rss()},
    dataBytes:Object.fromEntries(['enterprise','catalog','library'].map(x=>[x,statSync(join(root,x,'catalog.json')).size])),
    workload:{tenants:3,releases:9,operatorClients:7,listenerClients:3,separateStudioLane:1,mutationLane:1,consentedQualifiedUses:3},
    samples:Object.fromEntries(Object.entries(samples).map(([name,rows])=>[name,{n:rows.length,p50Ms:p(rows,.5),p95Ms:p(rows,.95),p99Ms:p(rows,.99),maxMs:p(rows,1)}]))},null,2));
} finally {
  child.kill();await exited;
  rmSync(scratch,{recursive:true,force:true});
}
