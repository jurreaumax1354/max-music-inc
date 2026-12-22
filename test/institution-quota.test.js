import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { initialize } from '../src/institution/local.js';
import { service } from '../src/institution/service.js';
import { wave } from '../src/institution/render.js';
import { checksum } from '../src/media/wave.js';

function fixture(test,size=32044) {
  const root=mkdtempSync(join(tmpdir(),'mix-'));
  test.after(()=>rmSync(root,{recursive:true,force:true}));
  const dir=join(root,'private');
  const model={institution:'mix-a',model:'max-owned',owner:'max',operator:'max'};
  const {service:s,store}=initialize(dir,model);
  const call=(who,op,input)=>s.execute(who,{op,input,key:randomUUID(),revision:s.state(who).revision}).data;
  const party=kind=>call('sponsor','party',{kind,name:kind}).id;
  const credit=party('artist'),label=party('label');
  for(const [invitee,id] of [['artist',credit],['label',label]]){
    const invite=call('sponsor','invite',{party:id,invitee}).id;
    call(invitee,'enroll',{invite});
  }
  const mandate=call('sponsor','mandate',{members:['artist','label','producer','reviewer','sponsor'],
    duration:3600000,title:'Recording'}).id;
  call('reviewer','approveMandate',{mandate});
  const project=call('artist','brief',{label,mandate,title:'Sessions',goal:'Mix'}).id;
  const stems=[7,11].map(period=>{
    const raw=Buffer.alloc(size);
    wave(i=>Math.sin(i/period)*6000).copy(raw);
    raw.writeUInt32LE(size-8,4);
    raw.writeUInt32LE(size-44,40);
    const sha256=checksum(raw);
    const asset=call('producer','intakeAsset',{project,credit,description:'Local',role:'stem',format:'audio/wav',
      provenance:{source:'synthetic',reference:'take'},data:raw.toString('base64'),sha256}).id;
    call('reviewer','reviewAsset',{asset,sha256,accept:true,evidence:'PCM inspected'});
    return asset;
  });
  const request={op:'mixStems',key:randomUUID(),revision:s.state('producer').revision,
    input:{project,stems,description:'Master'}};
  const snapshot=()=>store.read(data=>{
    const {revision,bytes,media,receipts,events}=data.enterprise.tenants[0];
    return {revision,bytes,count:media.length,receipts:receipts.length,events:events.length};
  });
  return {s,store,request,snapshot,dir,root,model};
}

test('Mix charges decoded bytes once, survives reopen and stays institution scoped',t=>{
  const {s,request,dir,model,root,snapshot}=fixture(t);
  const other=initialize(join(root,'other'),{...model,institution:'mix-b'}).service;
  const result=s.execute('producer',request);
  assert.equal(result.data.bytes,32044);
  assert.equal(result.data.status,'quarantined');
  assert.equal(snapshot().bytes,96132);
  const reopened=initialize(dir,model).service;
  assert.equal(reopened.execute('producer',request).receipt,result.receipt);
  assert.equal(reopened.state('reviewer').metrics.recordedBytes,96132);
  assert.deepEqual(reopened.state('reviewer').audit.at(-1).accounting,
    {recorded:64088,before:64088,after:96132,generated:32044});
  assert.equal(other.state('reviewer').metrics.bytes,0);
});

test('Overlapping mix writers cannot double charge; stale writes and duplicate masters fail',t=>{
  const {s,store,request,snapshot}=fixture(t);
  const competing={...request,key:randomUUID()};
  // Enter another writer at the exact point the first has generated but not committed.
  const overlap=fn=>store(data=>{
    const result=fn(data);
    assert.throws(()=>s.execute('producer',competing),/EEXIST/);
    return result;
  });
  service(overlap).execute('producer',request);
  assert.throws(()=>s.execute('producer',competing),/REVISION_CONFLICT/);
  competing.revision++;
  assert.throws(()=>s.execute('producer',competing),/DUPLICATE_ASSET/);
  assert.equal(snapshot().bytes,96132);
  assert.equal(snapshot().count,3);
});

test('Interrupted mix, bad stems and denied role leave no output; retry succeeds',t=>{
  const {s,store,request,snapshot}=fixture(t);
  const before=snapshot();
  const interrupted=fn=>store(data=>{
    fn(data);
    assert.equal(data.enterprise.tenants[0].bytes,96132);
    throw Error('interrupted');
  });
  assert.throws(()=>service(interrupted).execute('producer',request),/interrupted/);
  assert.throws(()=>s.execute('artist',request),/ACTION_DENIED/);
  assert.throws(()=>s.execute('producer',{...request,input:{...request.input,stems:[]}}),/STEM_COUNT/);
  assert.deepEqual(snapshot(),before);
  s.execute('producer',request);
  assert.equal(snapshot().bytes,96132);
});

test('Institution limit refuses a generated mix even when intake aggregate would allow it',t=>{
  const {s,request,snapshot}=fixture(t,360044);
  const before=snapshot();
  assert.equal(before.bytes,720088);
  assert.throws(()=>s.execute('producer',request),/QUOTA_EXHAUSTED/);
  assert.deepEqual(snapshot(),before);
  assert.equal(s.state('reviewer').audit.at(-1).reason,'QUOTA_EXHAUSTED');
});

test('A legacy undercount is measured and reconciled on the next successful write',t=>{
  const {s,request,store,snapshot}=fixture(t);
  s.execute('producer',request);
  store(data=>{
    data.enterprise.tenants[0].bytes=64088;
    data.audit.push({actor:'fixture',type:'historical_counter',at:new Date().toISOString()});
  });
  assert.equal(s.state('reviewer').metrics.bytes,96132);
  s.execute('sponsor',{op:'quote',input:{title:'Local',cents:0},revision:snapshot().revision,key:randomUUID()});
  assert.equal(snapshot().bytes,96132);
  assert.deepEqual(s.state('reviewer').audit.at(-1).accounting,
    {recorded:64088,before:96132,after:96132,generated:0});
});
