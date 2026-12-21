// Separate synthetic cardinality test. Never load an operator-supplied store.
import { createServer } from 'node:http';
import { once } from 'node:events';
import { mkdtempSync,rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';
import { initialize } from '../support/enterprise-fixture.js';
import { client,workflow } from '../support/enterprise-rehearsal.js';
import { enterprise } from '../src/enterprise/service.js';
import { createListener } from '../src/listen/http.js';
import { editions,fixtureKey } from '../src/listen/fixtures.js';
import { createIngestionStore } from '../src/catalog/ingestion.js';
import { qualifiedReceipt } from '../src/platform/usage.js';
import { record } from '../src/governance/audit.js';

const dir=mkdtempSync(join(tmpdir(),'scale-')), root=join(dir,'fixture');
const server=createServer();
try {
  const {store,catalog,fixture}=await initialize(root);
  catalog(s=>{
    const ingest=createIngestionStore(s);
    while(editions.length<100){
      const i=editions.length,title='Unreleased '+i, key=fixtureKey(i);
      const result=ingest.submit({...fixture.metadata,submissionKey:key,provenance:{source:'synthetic',reference:key},
        release:{...fixture.metadata.release,title}});
      assert.equal(result.kind,'accepted');
      editions.push([title,'Sora Vale','Ambient',1]);
    }
    Object.assign(s,ingest.snapshot());
  });
  const service=enterprise(store,fixture);
  const call=(actor,op,input)=>service.execute(actor,{op,input,revision:service.state(actor).revision,key:randomUUID()}).data;
  const run=await workflow(call)();
  const cuts=Array.from({length:10},(_,i)=>({caption:'Shot '+i,camera:run.stage.cameras[i%2].name,seconds:2}));
  const stage=call('producer','stage',{project:run.project.id,cameras:run.stage.cameras,cuts});
  assert.equal(call('producer','stageView',{stage:stage.id}).cuts.length,10);
  // Preload receipt-shaped history, not measured plays or a claim of 1000 sessions.
  store(s=>{
    const t=s.enterprise.tenants[0], permit=run.permit;
    for(let i=0;i<1000;i++){
      const track=permit.recordings[i%3];
      const event=qualifiedReceipt({method:'GET',bytes:11001,consent:true,listener:'history-'+i,
        version:track.version,release:permit.release,day:new Date().toISOString().slice(0,10)});
      t.usage.push({...event,...track,permit:permit.id,candidate:permit.candidate,artist:permit.artist,
        label:permit.label,evidence:permit.evidence,relationshipDigest:permit.relationshipDigest});
      record(s,'scale-fixture','qualified_preview',Date.now(),{tenant:t.id,receipt:event.id});
      t.revision++;
    }
  });
  assert(call('finance','reconcileOps',{}).reconciled);
  const listener=createListener(root,service);
  server.on('request',(req,res)=>listener(req,res,req.url.split('?')[0]).catch(()=>res.writeHead(503).end()));
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  const clients=Array.from({length:20},()=>client('http://127.0.0.1:'+server.address().port));
  for(const [i,c] of clients.entries()){
    assert.equal((await c('/listen/action',{action:'create',name:'scale-'+i,password:randomUUID()})).status,200);
    const state=(await c('/listen/state')).body;
    assert.equal(state.releases.length,100);
    assert(state.listener);
  }
  const ms=[],start=performance.now();
  for(let i=0;i<20;i++)await Promise.all(Array.from({length:5},async(_,j)=>{
    const at=performance.now(), query=j===4?'Unreleased':'Afterglow';
    const res=await clients[(5*i+j)%20]('/listen/discover?q='+query);
    assert.equal(res.status,200);
    assert.deepEqual(res.body.releases.map(r=>r.id),j===4?[]:[run.candidate.release]);
    ms.push(performance.now()-at);
  }));
  const elapsed=performance.now()-start;
  ms.sort((a,b)=>a-b);
  console.log(JSON.stringify({requests:ms.length,concurrency:5,clients:20,tenants:3,releases:100,
    extraMetadataOnly:91,seededReceipts:1000,shots:10,errors:0,p50:ms[49],p95:ms[94],p99:ms[98],
    requestsPerSecond:100000/elapsed,ms},null,2));
} finally {
  server.close();
  rmSync(dir,{recursive:true,force:true});
}
