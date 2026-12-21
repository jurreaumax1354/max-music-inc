import { check, distinct, get, operation as op, text } from '../enterprise/authority.js';
export const claims={
  claim:op(['artist','label'],({t,actor,input,id})=>{
    const a=t.affiliations.find(a=>a.actor===actor.id);
    check(a,'AFFILIATION_REQUIRED');
    const row={id,party:a.party,by:actor.id,subject:text(input.subject),evidence:text(input.evidence),state:'claimed'};
    t.claims.push(row);return row;
  }),
  reviewClaim:op('reviewer',({t,actor,input})=>{
    const row=get(t.claims,input.claim);distinct(actor,row.by);
    check(['confirmed','disputed'].includes(input.state),'INVALID_REVIEW',422);
    row.state=input.state;row.reviewer=actor.id;return row;
  }),
};
