import { activeQualification } from './assessment.js';
import { check, project, get, distinct, operation as op } from '../enterprise/authority.js';
import { useTool } from './tools.js';
export const tasks={
  assign:op('producer',({t,input,actor,principal,id,at})=>{
    const p=project(t,input.project,actor,at);
    const q=get(t.qualifications,input.qualification);
    check(activeQualification(q,at) && (!q.project||q.project===p.id) && principal(q.worker)?.active,'UNQUALIFIED');
    project(t,p.id,principal(q.worker),at);
    const job={id,project:p.id,brief:p.revision,worker:q.worker,qualification:q.id,
      tool:q.tool,state:'assigned',by:actor.id,end:Math.min(q.end,at+3600000)};
    t.jobs.push(job);return job;
  }),
  tool:op('icv',({t,input,actor,at,fixture})=>{
    const job=get(t.jobs,input.job), q=get(t.qualifications,job.qualification);
    const p=project(t,job.project,actor,at);
    check(job.worker===actor.id && job.state==='assigned' && job.end>at &&
      activeQualification(q,at) && job.brief===p.revision && job.tool===input.tool,'LEASE_DENIED');
    const result=useTool(job.tool,fixture.metadata);
    job.state='submitted';job.result=result;return {id:job.id,...result};
  }),
  acceptTask:op('reviewer',({t,input,actor,principal,at})=>{
    const job=get(t.jobs,input.job);distinct(actor,job.by);
    const p=project(t,job.project,actor,at);
    check(job.state==='submitted' && job.result.valid && principal(job.worker)?.active &&
      activeQualification(get(t.qualifications,job.qualification),at) && job.brief===p.revision,'RESULT_HELD');
    job.state='accepted';return job;
  }),
};
