import { hash } from '../recovery/ledger.js';
import { check, get, distinct, integer, project, text, operation as op } from '../enterprise/authority.js';
import { taxonomy } from './taxonomy.js';
import { useTool } from './tools.js';

export const activeQualification=(q,at)=>q &&
  (q.status===undefined||q.status==='active') && !q.revoked && q.start<=at && at<q.end;
const list=t=>t.assessments??=[];
function projectScope(t,input,actor,at) {return project(t,input.project,actor,at);}

export const assessments={
  competencies:op(['reviewer','producer','icv','sponsor'],()=>taxonomy),
  submitAssessment:op('icv',({t,actor,input,id,at,fixture})=>{
    const p=projectScope(t,input,actor,at);
    const card=taxonomy.find(c=>c.code===input.code);
    check(card,'UNKNOWN_COMPETENCY',422);
    // Record bounded evidence; only deterministic metadata evaluation executes.
    const sample=text(input.sample,300);
    const evaluation=card.code==='R6'?useTool('metadata-v1',fixture.metadata):null;
    const row={id,project:p.id,code:card.code,worker:actor.id,mode:card.mode,
      evidence:{sample,digest:hash([p.id,card.code,sample,evaluation]),evaluation},
      status:'submitted',submittedAt:at};
    list(t).push(row);return row;
  }),
  assess:op('reviewer',({t,actor,input,id,at,principal})=>{
    const e=get(list(t),input.assessment), p=project(t,e.project,actor,at);
    distinct(actor,e.worker);
    check(e.status==='submitted' && principal(e.worker)?.active && input.digest===e.evidence.digest,'ASSESSMENT_HELD');
    check(['active','held','rejected'].includes(input.decision),'ASSESSMENT_STATE',422);
    const reason=text(input.reason);
    if(input.decision==='active'){
      check(e.code==='R6' && e.mode==='software' && e.evidence.evaluation?.valid,'EXECUTION_UNQUALIFIED');
      const grant=get(t.mandates,p.mandate);
      const end=Math.min(grant.end,at+integer(input.duration,1,86400000));
      for(const previous of t.qualifications)if(previous.project===p.id && previous.worker===e.worker &&
        previous.code===e.code && previous.status==='active')previous.status='superseded';
      t.qualifications.push({id,assessment:e.id,project:p.id,worker:e.worker,code:e.code,
        assessor:actor.id,supervisor:actor.id,mode:e.mode,rubric:'metadata-v1',tool:'metadata-v1',
        status:'active',start:at,end});
      e.qualification=id;
    }
    e.status=input.decision;e.assessor=actor.id;e.reason=reason;e.assessedAt=at;return e;
  }),
  reviewQualification:op('reviewer',({t,actor,input,at})=>{
    const q=get(t.qualifications,input.qualification);
    check(q.project,'LEGACY_QUALIFICATION');
    project(t,q.project,actor,at);
    check(['held','revoked'].includes(input.status) && q.status!=='revoked','ASSESSMENT_STATE',422);
    q.status=input.status;
    q.review={by:actor.id,at,reason:text(input.reason)};
    for(const job of t.jobs)if(job.qualification===q.id && ['assigned','submitted'].includes(job.state))
      job.state='held';
    return q;
  }),
  escalateTask:op(['producer','icv'],({t,actor,input,at})=>{
    const job=get(t.jobs,input.job);
    project(t,job.project,actor,at);
    check([job.worker,job.by].includes(actor.id) && ['assigned','submitted','held'].includes(job.state) &&
      !job.escalation,'ESCALATION_DENIED');
    job.state='held';job.escalation={by:actor.id,reason:text(input.reason),at};return job;
  }),
  reviewEscalation:op('reviewer',({t,actor,input,at})=>{
    const job=get(t.jobs,input.job);
    project(t,job.project,actor,at);
    check(job.state==='held' && job.escalation && !job.resolution,'ESCALATION_DENIED');
    distinct(actor,job.escalation.by);
    job.state='closed';job.resolution={by:actor.id,reason:text(input.reason),at};
    return job;
  }),
};
