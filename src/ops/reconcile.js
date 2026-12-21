import { operation as op } from '../enterprise/authority.js';

export const reporting={
  reconcileOps:op(['sponsor','reviewer','finance'],({t,s,at})=>{
    const events=s.audit.filter(e=>e.tenant===t.id);
    const usage=events.filter(e=>e.type==='qualified_preview');
    const usageIds=new Set(usage.map(e=>e.receipt));
    const periods=t.statements.map(row=>({id:row.id,state:row.state,
      balanced:row.pool===row.artist+row.label+row.held,
      evidenceComplete:row.frontier.length===row.units&&row.frontier.every(id=>usageIds.has(id))}));
    return {projectCount:t.projects.length,usageCount:t.usage.length,usageAuditCount:usage.length,
      reconciled:usageIds.size===t.usage.length&&usageIds.size===usage.length&&t.usage.every(u=>usageIds.has(u.id)),
      activeGrants:t.mandates.filter(m=>!m.revoked&&m.start<=at&&m.end>at).length,
      revokedPreviews:t.rights.filter(r=>r.revoked).length,
      stages:t.stages.length,heldTasks:t.jobs.filter(j=>j.state==='held').length,periods};
  }),
};
