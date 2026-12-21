import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { serialize } from '../admin/storage.js';
import { hash, projection, seal, verifyLedger } from '../recovery/ledger.js';
import { check, distinct, operation as op } from '../enterprise/authority.js';

export const recovery={
  proposeRestore:op('recovery',({t,s,actor,input,id,fixture})=>{
    check(input.witness===s.ledger.tip,'WITNESS_STALE',409);
    check(!t.restore.some(r=>r.source===input.witness),'RESTORE_REPLAY',409);
    const plan={id,source:input.witness,by:actor.id,state:'held',sequence:s.ledger.sequence};
    if(input.coordinated===true) {
      check(fixture.frontier,'COORDINATED_MODE_UNAVAILABLE',409);
      plan.frontier=fixture.frontier();
    }
    t.restore.push(plan);return plan;
  }),
  authorizeStage:op('reviewer',({t,s,actor,input,id,fixture})=>{
    const plan=t.restore.find(p=>p.id===input.plan);
    check(plan && plan.state==='held' && s.audit.at(-1)?.receipt===plan.id &&
      s.audit.at(-1).previous===plan.source,'RESTORE_STALE',409);
    distinct(actor,plan.by);
    if(plan.frontier)check(hash(plan.frontier)===hash(fixture.frontier()),'FRONTIER_CHANGED',409);
    plan.state='approved-stage';plan.approval=id;return {plan:plan.id,restricted:true};
  }),
};

// Separate operator export, with a current separately supplied ledger receipt.
// A failed write leaves an unusable directory and never touches the live root.
export function exportStage(store,destination,receipt,fail=()=>{}) {
  return store.read(s=>{
    check(receipt && s.ledger.tip===receipt && s.audit.at(-1)?.projection===projection(s),'WITNESS_STALE',409);
    verifyLedger(s);
    check(s.audit.at(-1).type==='authorizeStage','STAGE_NOT_APPROVED');
    const stage=structuredClone(s);
    stage.recoveryHold='enterprise-review-required';
    const start=stage.audit.length;
    stage.audit.push({actor:'recovery-stage',type:'restricted_export',at:new Date().toISOString(),receipt});
    seal(stage,start);
    const path=resolve(destination);
    mkdirSync(path,{mode:0o700});
    fail('after-mkdir');
    const snapshot=serialize(stage);
    writeFileSync(join(path,'snapshot.json'),snapshot,{flag:'wx',mode:0o600,flush:true});
    fail('after-snapshot');
    const result={restricted:true,receipt,digest:hash(snapshot),sequence:stage.ledger.sequence};
    writeFileSync(join(path,'restricted.json'),JSON.stringify(result),{flag:'wx',mode:0o600,flush:true});
    return result;
  });
}
