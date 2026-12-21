import test from 'node:test';
import assert from 'node:assert/strict';
import { live, mandate } from '../src/enterprise/authority.js';
import { eligible } from '../src/platform/eligibility.js';
import { allocate } from '../src/finance/allocation.js';
import { qualifiedReceipt } from '../src/platform/usage.js';
import { external } from '../src/infra/ports.js';

test('effective dates, wrong members and revoked mandates cannot authorize a command',()=>{
  const row={id:'mandate',members:['artist'],start:10,end:20};
  const t={mandates:[row]};
  assert(live(row,10));
  assert(!live(row,20));
  assert.throws(()=>mandate(t,'mandate',{id:'label'},10),/MANDATE_REQUIRED/);
  assert.throws(()=>mandate(t,'mandate',{id:'artist'},20),/MANDATE_REQUIRED/);
  row.revoked=true;
  assert.throws(()=>mandate(t,'mandate',{id:'artist'},10),/MANDATE_REQUIRED/);
});

test('preview projection refuses conflicting claims, stale version, missing scope and expired rights',()=>{
  const asset={id:'version-a',sha256:'fixture-digest-a'};
  const t={rights:[{release:'release',territory:'US',assets:[asset],end:20,mandate:'grant'}],
    claims:[],mandates:[{id:'grant',start:0,end:20}]};
  assert(eligible(t,'release',asset,'US',10));
  assert(!eligible(t,'release',{...asset,id:'version-b'},'US',10));
  assert(!eligible(t,'release',{...asset,sha256:'fixture-digest-b'},'US',10));
  assert(!eligible(t,'release',asset,'DE',10));
  assert(!eligible(t,'release',asset,'US',20));
  t.claims.push({subject:'release',state:'disputed'});
  assert(!eligible(t,'release',asset,'US',10));
  assert.deepEqual(allocate(101,6300,true),{artist:0,label:0,held:101});
});

test('no qualified use for HEAD or non-consented delivery; no external adapter activation',()=>{
  const d={method:'GET',bytes:8192,consent:true,listener:'fixture-user',version:'v',release:'r',day:'fixture-day'};
  const event=qualifiedReceipt(d);
  assert(event && !Object.values(event).includes(d.listener));
  assert.deepEqual(qualifiedReceipt({...d,bytes:10000}),event);
  assert.equal(qualifiedReceipt({...d,method:'HEAD'}),null);
  assert.equal(qualifiedReceipt({...d,consent:false}),null);
  assert.throws(external,/EXTERNAL_ACTIVATION_DISABLED/);
});
