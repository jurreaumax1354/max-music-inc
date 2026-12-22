import { check, integer, get, operation as op, project, text, live, distinct } from '../enterprise/authority.js';
import { hash } from '../recovery/ledger.js';
import { allocate } from '../finance/allocation.js';
import { bytes, intact } from './studio.js';

function clear(t,r,at) {
  const p=get(t.projects,r.project);
  return !t.transfer && (!r.hold || r.hold.state==='cleared') && r.premium===false && r.scope==='local-synthetic' && live(r,at) && r.state==='approved' && live(get(t.mandates,p.mandate),at)
    && r.pin===p.client?.pin && r.pin===hash(p.desks)
    && !t.claims.some(c=>c.subject===r.id && c.state!=='dismissed');
}

function available(t,r,actor,at) {
  return clear(t,r,at) && r.territory===actor.territory;
}

export function catalogue(t,actor,at,term='') {
  const matches=t.rights.filter(r=>available(t,r,actor,at) &&
    [r.title,r.artist,r.genre].some(value=>value.toLowerCase().includes(term.toLowerCase())));
  return matches.map(({id,title,artist,genre})=>({id,title,artist,genre,
    saved:actor.playlist?.includes(id)??false,
    score:actor.preference===genre?1:0})).sort((a,b)=>b.score-a.score);
}

function post(t,ref,units,debit,credit) {
  check(!t.journal.some(row=>row.ref===ref),'ALREADY_POSTED');
  t.journal.push({ref,entries:[{account:debit,units},{account:credit,units:-units}]});
}

export const release={
  listEdition:op(['editor','artist'],({t,actor,id,input,at})=>{
    const p=project(t,input.project,actor,at);
    if(actor.role==='artist')check(t.affiliations.some(a=>a.actor===actor.id && a.party===p.artist),'ARTIST_REQUIRED');
    check(p.client && p.client.pin===input.pin && !t.rights.some(r=>r.project===p.id && r.state!=='rejected'),'EDITION_HELD');
    const album=input.collection?get(t.albums??[],input.collection):null;
    const position=album?integer(input.position,1,100):1;
    if(album)check(album.artist===p.artist && !t.rights.some(r=>r.collection===album.id &&
      r.position===position && r.state!=='rejected'),'ALBUM_CONFLICT');
    const cover=input.cover?get(t.media??[],input.cover):null;
    if(cover)check(cover.project===p.id && cover.role==='artwork' &&
      cover.status==='accepted-for-candidate','COVER_HELD');
    const row={id,project:p.id,pin:p.client.pin,title:input.title?text(input.title):p.title,
      collection:album?.id,position,cover:cover?.id,artist:get(t.parties,p.artist).name,
      album:album?album.title:input.album?text(input.album,80):null,genre:text(input.genre,40),art:integer(input.art??0,0,9),work:p.desks.S02.work,master:p.desks.S08.file.sha256,
      video:p.desks.S10.file.sha256,by:actor.id,state:'pending'};
    t.rights.push(row);
    return row;
  }),
  license:op('reviewer',({t,input,actor,at,principal})=>{
    const r=get(t.rights,input.release),p=project(t,r.project,actor,at);
    check(r.state==='pending' && input.pin===r.pin && hash(p.desks)===r.pin,'RIGHTS_HELD');
    intact(t,p,at,principal);
    const start=integer(input.start,0,at+86400000);
    const end=integer(input.end,Math.max(at,start)+1,get(t.mandates,p.mandate).end);
    check(typeof input.territory==='string' && /^[A-Z]{2}$/.test(input.territory),'TERRITORY');
    check(input.premium===undefined || input.premium===false,'PAYMENT_DISABLED');
    const evidence=['composition','recording','visual','sync'].map(kind=>({kind,ref:text(input[kind])}));
    return Object.assign(r,{start,end,territory:input.territory,premium:false,evidence,
      scope:'local-synthetic',approvedBy:actor.id,state:'approved'});
  }),
  rejectEdition:op('reviewer',({t,input,actor,at})=>{
    const r=get(t.rights,input.release);
    project(t,r.project,actor,at);
    check(r.state==='pending' && input.pin===r.pin,'REVIEW_HELD');
    r.state='rejected';
    r.reason=text(input.reason);r.reviewer=actor.id;r.reviewedAt=at;
    return r;
  }),
  holdRelease:op('sponsor',({t,input,at,actor})=>{
    const r=get(t.rights,input.release);
    project(t,r.project,actor,at);
    check(clear(t,r,at),'NOT_AVAILABLE');
    if(r.delivery?.state==='queued')r.delivery.state='failed';
    return r.hold={by:actor.id,at,reason:text(input.reason),state:'held'};
  }),
  appealHold:op('artist',({t,input,at,actor})=>{
    const r=get(t.rights,input.release);
    const p=project(t,r.project,actor,at);
    check(r.hold?.state==='held' && t.affiliations.some(a=>a.actor===actor.id && a.party===p.artist),'NO_HOLD');
    return Object.assign(r.hold,{appeal:text(input.evidence),state:'appealed'});
  }),
  decideAppeal:op('reviewer',({t,input,at,actor})=>{
    const r=get(t.rights,input.release);
    project(t,r.project,actor,at);
    check(r.hold?.state==='appealed' && typeof input.upheld==='boolean','NO_APPEAL');
    distinct(actor,r.hold.by);
    return Object.assign(r.hold,{decision:text(input.reason),reviewer:actor.id,state:input.upheld?'upheld':'cleared'});
  }),
  failDelivery:op('industry',({t,input,at})=>{
    const r=get(t.rights,input.release);
    check(clear(t,r,at) && r.delivery?.state==='queued' && r.delivery.digest===input.digest,'DELIVERY_HELD');
    return Object.assign(r.delivery,{state:'failed',reason:text(input.reason)});
  }),
  retryDelivery:op('editor',({t,input,actor,at})=>{
    const r=get(t.rights,input.release);
    project(t,r.project,actor,at);
    check(clear(t,r,at) && r.delivery?.state==='failed','DELIVERY_HELD');
    return Object.assign(r.delivery,{state:'queued',digest:hash(r),retryAt:at});
  }),
  distribute:op('editor',({t,input,actor,at,id})=>{
    const r=get(t.rights,input.release);
    project(t,r.project,actor,at);
    check(clear(t,r,at) && !r.delivery,'DISTRIBUTION_HELD');
    return r.delivery={id,destination:'local-inbox',digest:hash(r),state:'queued'};
  }),
  receive:op('industry',({t,input,actor,at})=>{
    const r=get(t.rights,input.release);
    check(clear(t,r,at) && r.delivery?.state==='queued' && input.digest===r.delivery.digest,'RECEIPT_HELD');
    return Object.assign(r.delivery,{by:actor.id,at,state:'received'});
  }),
  withdrawEdition:op(['sponsor','reviewer'],({t,input,at})=>{
    const r=get(t.rights,input.release);
    check(!r.revoked,'ALREADY_WITHDRAWN');
    r.revoked=true;r.withdrawnAt=at;
    if(r.delivery) r.delivery.state='recalled';
    return {release:r.id,at};
  }),
  dispute:op(['artist','label'],({t,input,at,actor,id})=>{
    const r=get(t.rights,input.release);
    project(t,r.project,actor,at);
    const row={id,subject:r.id,by:actor.id,evidence:text(input.evidence),state:'open'};
    t.claims.push(row);
    return row;
  }),
  resolveCase:op('reviewer',({t,input,actor})=>{
    const c=get(t.claims,input.claim);
    check(c.state==='open' && typeof input.upheld==='boolean','CASE_HELD');
    c.state=input.upheld?'upheld':'dismissed';
    c.reason=text(input.reason);c.reviewer=actor.id;
    if(input.upheld){
      const r=get(t.rights,c.subject);
      r.revoked=true;
      if(r.delivery) r.delivery.state='recalled';
    }
    return c;
  }),
  library:op('listener',({t,actor,input,at})=>{
    check(Array.isArray(input.queue) && input.queue.length<=50 &&
      input.queue.every(id=>available(t,get(t.rights,id),actor,at)),'INELIGIBLE');
    actor.playlist=[...new Set(input.queue)];
    actor.preference=input.preference?text(input.preference):null;
    actor.position=integer(input.position,0,2000);
    return {count:actor.playlist.length};
  }),
  play:op('listener',({t,input,actor,at,id})=>{
    const r=get(t.rights,input.release);
    check(available(t,r,actor,at) && input.consent===true,'PLAYBACK_HELD');
    const day=Math.floor(at/86400000);
    const key=hash([actor.id,r.id,r.pin,day]);
    if(!t.usage.some(u=>u.key===key))t.usage.push({id,key,day,release:r.id,pin:r.pin,at});
    return {release:r.id,video:input.video===true};
  }),
  reconcile:op('finance',({t,input,id})=>{
    const r=get(t.rights,input.release), p=get(t.projects,r.project);
    const terms=get(t.agreements,p.desks.S14.agreement);
    const uses=t.usage.filter(u=>u.release===r.id && !u.statement);
    check(uses.length && !t.claims.some(c=>c.subject===r.id && c.state!=='dismissed'),'ACCOUNTING_HELD');
    const units=integer(terms.pool*uses.length,0,1000000);
    const row={id,release:r.id,uses:uses.map(u=>u.id),units,...allocate(units,terms.artistBps,false),state:'review'};
    for(const u of uses)u.statement=id;
    t.statements.push(row);
    return row;
  }),
  close:op('reviewer',({t,input,actor})=>{
    const row=get(t.statements,input.statement);
    check(row.state==='review' && row.artist+row.label===row.units &&
      !t.claims.some(c=>c.subject===row.release && c.state!=='dismissed'),'ACCOUNTING_HELD');
    row.state='closed';row.by=actor.id;
    post(t,row.id,row.units,'royalty expense','payable');
    return row;
  }),
  reverse:op('finance',({t,input,id,actor})=>{
    const row=get(t.statements,input.statement);
    distinct(actor,row.by);
    check(row.state==='closed' && !t.adjustments.some(a=>a.original===row.id),'NOT_CLOSED');
    const correction={id,original:row.id,reason:text(input.reason),units:-row.units};
    t.adjustments.push(correction);
    post(t,id,row.units,'payable','royalty expense');
    return correction;
  })
};

// Never cache playable bytes in command receipts; reauthorize even on replay.
export function playback(t,actor,at,{release,video}) {
  const r=get(t.rights,release);
  check(available(t,r,actor,at),'PLAYBACK_HELD');
  const d=get(t.projects,r.project).desks;
  const asset=(video?d.S10:d.S08).file;
  bytes(asset);
  return {asset,frames:d.S12.frames,captions:d.S11.captions,focus:d.S13.focus};
}
