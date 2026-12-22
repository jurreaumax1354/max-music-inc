import { check, get, project, text, integer, operation as op } from '../enterprise/authority.js';


export const operations={
  delegate:op('sponsor',({t,input,at})=>{
    check(t.manifest.model==='max-managed' && !t.transfer,'NOT_MANAGED');
    t.delegatedUntil=at+integer(input.duration,0,86400000);
    return {until:t.delegatedUntil};
  }),
  transfer:op('sponsor',({t,input,at})=>{
    check(!t.transfer,'ALREADY_FROZEN');
    return t.transfer={successor:text(input.successor),at,manifest:t.manifest.digest};
  }),
  checkpoint:op('recovery',({s,t,id,actor})=>{
    const row={id,by:actor.id,tip:s.ledger.tip,revision:t.revision,scope:'restricted'};
    t.restore.push(row);
    return row;
  }),
  approveCheckpoint:op('reviewer',({t,input,actor})=>{
    const row=get(t.restore,input.checkpoint);
    check(!row.approved && row.tip===input.tip && row.revision+1===t.revision,'STALE_CHECKPOINT');
    row.approved=actor.id;
    return row;
  }),
  authorizeProject:op('label',({t,input,actor,at})=>{
    const p=project(t,input.project,actor,at);
    check(t.affiliations.some(a=>a.actor===actor.id && a.party===p.label),'LABEL_REQUIRED');
    return p.authorization={by:actor.id,deadline:at+integer(input.duration,1,86400000)};
  }),
  artistProfile:op('artist',({t,input,actor})=>{
    const membership=t.affiliations.find(a=>a.actor===actor.id);
    check(membership,'ENROLL_FIRST');
    const artist=get(t.parties,membership.party);
    artist.bio=text(input.bio);
    return artist;
  }),
  serviceCase:op(['artist','label','support'],({t,input,actor,id,at})=>{
    const ticket={id,by:actor.id,issue:text(input.issue),due:at+3600000};
    t.tickets.push(ticket);
    return ticket;
  }),
  closeCase:op('support',({t,input,at})=>{
    const ticket=get(t.tickets,input.ticket);
    check(!ticket.closed,'CLOSED');
    ticket.closed=at;ticket.resolution=text(input.resolution);
    return ticket;
  }),
  processEvents:op('support',({t,input})=>{
    const event=get(t.events,input.event);
    if(event.processed)return {duplicate:true};
    check(event.sequence===t.cursor+1,'SEQUENCE_GAP');
    event.processed=true;t.cursor++;
    t.totals[event.type]=(t.totals[event.type]??0)+1;
    return {sequence:t.cursor};
  })
};
