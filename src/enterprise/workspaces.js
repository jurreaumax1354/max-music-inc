import { check, get, distinct, operation as op, text, integer } from './authority.js';
export const workspaces={
  mandate:op('sponsor',({t,actor,input,id,at,principal})=>{
    check(Array.isArray(input.members) && input.members.length>0 && input.members.length<=16 &&
      input.members.every(x=>principal(x)?.active && t.members.includes(x)),'INVALID_MEMBERS',422);
    const command={id,title:text(input.title),members:[...new Set(input.members)],by:actor.id,start:at,
      end:at+integer(input.duration,1,86400000),revoked:true,pending:true};
    t.mandates.push(command);return command;
  }),
  approveMandate:op('reviewer',({t,input,actor,at})=>{
    const row=get(t.mandates,input.mandate);
    distinct(actor,row.by);
    check(row.pending && row.end>at,'MANDATE_EXPIRED');
    row.pending=false;row.revoked=false;return row;
  }),
  revokeMandate:op(['sponsor','reviewer'],({t,input})=>{
    const row=get(t.mandates,input.mandate);
    row.pending=false;row.revoked=true;return row;
  }),
  suspend:op('sponsor',({s,t,input,actor,principal})=>{
    const p=principal(input.actor);
    check(p?.tenant===t.id && p.id!==actor.id && !['sponsor','reviewer'].includes(p.role),'DENIED');
    p.active=false;
    for(const job of t.jobs) if(job.worker===p.id && job.state==='assigned')job.state='held';
    return {id:p.id,active:false};
  }),
};
