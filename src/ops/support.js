import { check, get, operation as op } from '../enterprise/authority.js';
export const support={
  ticket:op(['support','artist','label'],({t,input,id,actor})=>{
    const permit=get(t.rights,input.permit);
    const c=get(t.candidates,permit.candidate), p=get(t.projects,c.project);
    check(actor.role==='support'||t.affiliations.some(a=>a.actor===actor.id && [p.artist,p.label].includes(a.party)),'DENIED');
    const row={id,permit:permit.id,by:actor.id,category:'eligibility',state:'open'};
    t.tickets.push(row);return row;
  }),
  resolveTicket:op('reviewer',({t,input,at})=>{
    const ticket=get(t.tickets,input.ticket);
    check(ticket.state==='open','TICKET_CLOSED',409);
    get(t.rights,ticket.permit).revoked=true;
    ticket.state='held';ticket.resolvedAt=at;return ticket;
  }),
};
