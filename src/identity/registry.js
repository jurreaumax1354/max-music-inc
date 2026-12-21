import { check, text, operation as op, get } from '../enterprise/authority.js';

export const identity={
  invite:op('sponsor',({t,input,id,actor,at})=>{
    const party=get(t.parties,input.party);
    check(['artist','label'].includes(party.kind),'INVALID_PARTY',422);
    check(t.members.includes(actor.id),'DENIED');
    const row={id,party:party.id,invitee:text(input.invitee),by:actor.id,end:at+3600000,state:'pending'};
    t.invites.push(row);return row;
  }),
  revokeInvite:op('sponsor',({t,input})=>{
    const pending=get(t.invites,input.invite);
    check(pending.state==='pending','INVITE_CLOSED',409);
    pending.state='revoked';return pending;
  }),
  enroll:op(['artist','label'],({t,input,actor,principal,at})=>{
    const i=get(t.invites,input.invite);
    const party=get(t.parties,i.party);
    check(i.state==='pending' && i.end>at && i.invitee===actor.id && party.kind===actor.role &&
      principal(i.by)?.active,'INVITE_INVALID');
    check(!t.affiliations.some(a=>a.actor===actor.id),'ALREADY_ENROLLED',409);
    i.state='accepted';
    const membership={id:i.id,actor:actor.id,party:i.party};
    t.affiliations.push(membership);return membership;
  }),
  party:op('sponsor',({t,input,id})=>{
    check(['artist','label','contributor'].includes(input.kind),'INVALID_PARTY',422);
    const p={id,name:text(input.name),kind:input.kind};t.parties.push(p);return p;
  }),
};
