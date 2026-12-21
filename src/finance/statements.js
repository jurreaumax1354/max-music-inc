import { verifyEdition } from '../identity/relationships.js';
import { hash } from '../recovery/ledger.js';
import { check, get, distinct, operation as op } from '../enterprise/authority.js';
import { usage } from './usage.js';
import { allocate } from './allocation.js';
export const finance={
  statement:op('finance',({t,input,id,actor,at,fixture})=>{
    const a=get(t.agreements,input.agreement), p=get(t.projects,a.project);
    const c=get(t.candidates,input.candidate);
    const day=new Date(at).toISOString().slice(0,10);
    check(a.state==='approved' && c.project===p.id,'AGREEMENT_HELD');
    check(!t.statements.some(s=>s.project===p.id && s.day===day),'PERIOD_ALREADY_FROZEN',409);
    const events=usage(t,c.release,day).filter(e=>e.candidate===c.id);
    const graph=verifyEdition(t,c,fixture);
    check(events.every(e=>e.artist===p.artist&&e.label===p.label&&e.relationshipDigest===hash(graph)&&
      t.rights.some(r=>r.id===e.permit&&r.candidate===c.id&&(!r.relationshipDigest||r.relationshipDigest===e.relationshipDigest))&&
      graph.evidence===e.evidence&&graph.recordings.some(x=>x.recording===e.recording&&x.version===e.version&&
        x.sha256===e.sha256&&x.composition===e.composition&&hash(x.credits)===hash(e.credits))),
      'ATTRIBUTION_CONFLICT',409);
    check(events.length>0,'NO_QUALIFIED_USE',409);
    const amounts=allocate(a.pool,a.artistBps,t.claims.some(x=>x.subject===c.release && x.state==='disputed'));
    const row={id,day,project:p.id,agreement:a.id,artistParty:p.artist,labelParty:p.label,pool:a.pool,
      units:events.length,frontier:events.map(e=>e.id),...amounts,state:'review',by:actor.id};
    t.statements.push(row);return row;
  }),
  closeStatement:op('reviewer',({t,input,actor})=>{
    const row=get(t.statements,input.statement);distinct(actor,row.by);
    check(row.state==='review' && row.artist+row.label+row.held===row.pool,'RECONCILIATION_CONFLICT',409);
    row.state='closed';row.reviewer=actor.id;return row;
  }),
  adjustment:op('finance',({t,input,id})=>{
    const row=get(t.statements,input.statement);
    check(row.state==='closed' && !t.adjustments.some(a=>a.statement===row.id),'ADJUSTMENT_CONFLICT',409);
    const adjustment={id,statement:row.id,artist:-row.artist,label:-row.label,held:-row.held};
    t.adjustments.push(adjustment);return adjustment;
  }),
  myStatements:op(['artist','label'],({t,actor})=>{
    const member=t.affiliations.find(a=>a.actor===actor.id);
    if(!member)return [];
    const role=actor.role;
    return t.statements.filter(s=>s.state==='closed' && s[role+'Party']===member.party)
      .map(s=>({id:s.id,day:s.day,amount:s[role],units:s.units,held:s.held>0}));
  }),
};
