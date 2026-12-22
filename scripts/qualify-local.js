// A disposable loopback server; never target a configured deployment.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdtempSync,renameSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';

const dir=mkdtempSync(join(tmpdir(),'music-qualification-'));
const root=join(dir,'instance');
const port=3039,base='http://127.0.0.1:'+port;
const app=spawn(process.execPath,['scripts/listen.js'],{env:{
  PATH:process.env.PATH,NODE_ENV:'test',PORT:String(port),MUSIC_ROOT:root,
  MUSIC_ID:'qualify',MUSIC_OWNER:'max',MUSIC_OPERATOR:'max',MUSIC_MODEL:'max-owned'
}});
let log='';
app.stderr.on('data',chunk=>{log+=chunk;});
const closed=once(app,'close');
const samples={};
async function timed(label,fn){
  const before=performance.now();
  const result=await fn();
  (samples[label]??=[]).push(performance.now()-before);
  return result;
}
try{
  // Wait for this instance's own listening signal before making requests.
  await Promise.race([once(app.stdout,'data'),closed.then(()=>{throw Error('startup failed');})]);
  const probe=async status=>assert.equal((await fetch(base+'/readyz')).status,status);
  await probe(200);
  const sessions=await Promise.all(Array.from({length:10},(_,i)=>timed('create',async()=>{
    const res=await fetch(base+'/listen/action',{method:'POST',headers:{'content-type':'application/json'},
      body:JSON.stringify({action:'create',name:'reader'+i,password:crypto.randomUUID()})});
    assert.equal(res.status,200);
    return res.headers.get('set-cookie').split(';')[0];
  })));
  async function read(cookie){
    const version=await timed('stateAndFind',async()=>{
      const res=await fetch(base+'/listen/state',{headers:{cookie}});
      assert.equal(res.status,200);
      const {listener,releases}=await res.json();
      assert.ok(listener);
      return releases.find(r=>r.title==='Afterglow').tracks[0].version;
    });
    await timed('range',async()=>{
      const res=await fetch(base+'/listen/audio?id='+version,{headers:{cookie,range:'bytes=0-3'}});
      assert.equal(res.status,206);
      assert.equal(await res.text(),'RIFF');
    });
  }
  for(let round=0;round<10;round++){
    if(round===5){
      const lib=join(root,'audience/library/catalog.json'),held=join(dir,'held');
      renameSync(lib,held);
      try{
        await probe(503);
        await Promise.all(sessions.map(async cookie=>assert.equal(
          (await fetch(base+'/listen/state',{headers:{cookie}})).status,503)));
      }finally{renameSync(held,lib);}
      await probe(200);
    }
    await Promise.all(sessions.map(read));
  }
  await delay(20);
  assert.match(log,/dependency_failed[\s\S]*dependency_restored/);
  console.log(log);
  for(const [key,values] of Object.entries(samples)){
    values.sort((a,b)=>a-b);
    console.log(key,values.length,'p50/p95/max ms',...[.5,.95,1].map(p=>values[Math.ceil(p*values.length)-1].toFixed(2)));
  }
}finally{
  app.kill();
  await closed;
  rmSync(dir,{recursive:true,force:true});
}
