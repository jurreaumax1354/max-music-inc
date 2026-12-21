import { useTool } from './tools.js';
import { capabilities } from './registry.js';
import { check, integer, distinct, operation as op, text } from '../enterprise/authority.js';
export const qualifications={
  qualify:op('reviewer',({t,actor,principal,at,input,id,fixture})=>{
    const worker=principal(input.worker), card=capabilities[input.capability];
    check(worker?.role==='icv' && worker.active && t.members.includes(worker.id) && Object.hasOwn(capabilities,input.capability) && card.tool===input.tool,'UNQUALIFIED');
    distinct(actor,worker.id);
    const evaluation=useTool(card.tool,fixture.metadata);
    check(evaluation.valid,'EVALUATION_FAILED');
    const row={id,worker:worker.id,assessor:actor.id,rubric:card.rubric,tool:card.tool,
      evidence:text(input.evidence),evaluation,start:at,end:at+integer(input.duration,1,86400000)};
    t.qualifications.push(row);return row;
  }),
};
