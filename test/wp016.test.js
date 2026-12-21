import test from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { mkdtempSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { initialize } from '../support/enterprise-fixture.js';
import { workflow } from '../support/enterprise-rehearsal.js';
import { enterprise } from '../src/enterprise/service.js';
import { openStorage } from '../src/admin/storage.js';
import { hash } from '../src/recovery/ledger.js';
import { checkScene, verifyEdition } from '../src/identity/relationships.js';
import { checksum } from '../src/media/wave.js';

function directory(t){
  const root=mkdtempSync(join(tmpdir(),'wp016-'));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  return join(root,'instance');
}

test('verified catalog reuse isolates callbacks, detects byte damage, recovery holds and external changes',t=>{
  const path=directory(t), store=openStorage(path,{reuseCatalog:true});
  store(s=>{s.originals={asset:'aaaa'};});
  store.read(s=>{s.originals.asset='bbbb';s.audit.push({});});
  assert.equal(store.read(s=>s.originals.asset),'aaaa');
  assert.equal(store.read(s=>s.audit.length),0);
  const file=join(path,'catalog.json'), content=readFileSync(file,'utf8');
  writeFileSync(file,content.replace('aaaa','xxxx'));
  assert.throws(()=>store.read(s=>s),/Invalid catalog/);
  writeFileSync(file,content);
  openStorage(path)(s=>{s.originals.asset='cccc';});
  assert.equal(store.read(s=>s.originals.asset),'cccc');
  store(s=>{s.recoveryHold=true;});
  assert.throws(()=>store.read(s=>s),/RECOVERY_HOLD/);
});

test('reviewed relationships join exact usage and reject duplicate aliases, foreign scope and stale inputs',async t=>{
  const {store,fixture,catalog}=await initialize(directory(t));
  const service=enterprise(store,fixture);
  const call=(who,op,input)=>service.execute(who,{op,input,key:randomUUID(),revision:service.state(who).revision}).data;
  const run=await workflow(call)(), c=run.candidate, project=c.project;
  const alias={party:run.project.artist,alias:'demo:artist',evidence:'Synthetic fixture'};
  const binding=call('reviewer','bindAlias',alias);
  assert.equal(call('reviewer','resolveAlias',{alias:'DEMO:artist'}).binding,binding.id);
  assert.throws(()=>call('reviewer','bindAlias',alias),/DUPLICATE_ALIAS/);
  assert.throws(()=>call('reviewer','bindAlias',{...alias,party:run.project.label}),/CONFLICTING_ALIAS/);
  const foreign=call('other-sponsor','party',{kind:'artist',name:'Sora Vale'});
  assert.throws(()=>call('reviewer','bindAlias',{...alias,party:foreign.id}),/NOT_FOUND/);
  assert.throws(()=>call('artist','lineage',{candidate:c.id}),/ACTION_DENIED/);
  const a=catalog.read(s=>s.assets.find(a=>a.id===c.assets[0].id));
  const lineage=()=>call('reviewer','lineage',{candidate:c.id});
  assert.equal(hash(lineage().graph),c.relationshipDigest);
  assert(service.evaluator()(c.release,a,'US',run.permit.evidence));
  assert(!service.evaluator()(c.release,a,'US','changed'));
  service.delivery(a,Buffer.alloc(9000),'GET','synthetic',true);
  const [use]=lineage().uses;
  assert.deepEqual(use.credits,[run.project.artist]);
  assert.equal(use.permit,run.permit.id);
  assert.equal(use.recording,a.recordingId);
  assert.equal(use.evidence,run.permit.evidence);
  assert.equal(use.label,run.project.label);
  const tenant=()=>store.read(s=>s.enterprise.tenants[0]);
  const duplicate=tenant();
  duplicate.parties.push(duplicate.parties[0]);
  assert.throws(()=>verifyEdition(duplicate,c,fixture),/AMBIGUOUS_ID/);
  const old=tenant();
  delete old.candidates[0].relationshipDigest;
  delete old.rights[0].relationshipDigest;
  const legacy=enterprise({read:f=>f({enterprise:{tenants:[old]}})},fixture);
  assert(legacy.permits(c.release,a,'US'));
  old.rights[0].revoked=true;
  assert(!legacy.permits(c.release,a,'US'));
  const work=call('editor','composition',{project,title:'Orbit',reference:'syn-local'});
  assert.throws(()=>call('editor','composition',work),/DUPLICATE_WORK/);
  const deliver=call('producer','deliverable',{take:run.revised.id,stage:run.stage.id,job:run.task.id});
  const input={deliverable:deliver.id,pin:deliver.pin};
  call('reviewer','accept',input);
  assert.throws(()=>call('editor','admit',{...input,works:[work.id]}),/WORK_COUNT/);
  const next=call('editor','admit',{...input,works:Array(3).fill(work.id)});
  assert(call('editor','lineage',{candidate:next.id}).graph.recordings.every(x=>x.composition===work.id));
  assert.throws(()=>call('finance','statement',{candidate:next.id,agreement:run.agreement.id}),/NO_QUALIFIED_USE/);
  const bytes=Buffer.from('immutable fixture'), visual={id:'visual',project,role:'artwork',version:1,
    status:'accepted-for-candidate',sha256:checksum(bytes),data:bytes.toString('base64')};
  const staged=tenant();
  staged.media=[visual];
  const stage={...run.stage,visuals:[{id:visual.id,sha256:visual.sha256,version:1}]};
  checkScene(staged,stage);
  staged.media.push({...visual,id:'replacement',parent:visual.id,version:2});
  assert.throws(()=>checkScene(staged,stage),/SCENE_ASSET_HELD/);
  call('producer','reviseBrief',{project,goal:'New revision'});
  assert.throws(lineage,/STALE_RELATIONSHIP/);
  assert(!service.permits(c.release,a,'US'));
  assert(store.read(s=>s.audit.some(e=>e.receipt===binding.id&&e.actor==='reviewer')));
});

test('verified ledger reads still require a matching witness, a clean fence and current grants',async t=>{
  const root=directory(t), {store}=await initialize(root);
  const authority=join(root,'enterprise.authority');
  const head=join(authority,'head.json'), saved=readFileSync(head);
  const active=()=>store.read(s=>s.enterprise.actors.find(a=>a.id==='artist').active);
  assert(active());
  store.read(s=>{s.enterprise.actors.find(a=>a.id==='artist').active=false;});
  assert(active());
  writeFileSync(head,'truncated');
  assert.throws(active,/AUTHORITY_MISMATCH/);
  writeFileSync(head,saved);
  const pending=join(authority,'pending');
  writeFileSync(pending,'pending');
  assert.throws(active,/AUTHORITY_MISMATCH/);
  rmSync(pending);
  const other=openStorage(join(root,'enterprise'));
  other(s=>{
    s.enterprise.actors.find(a=>a.id==='artist').active=false;
    s.audit.push({actor:'sponsor',at:new Date().toISOString(),type:'suspend'});
  });
  assert(!active());
});
