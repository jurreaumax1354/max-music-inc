import { verifyEdition } from '../identity/relationships.js';
import { check, distinct, get, operation as op } from '../enterprise/authority.js';
import { hash } from '../recovery/ledger.js';

export function eligible(t,release,asset,territory,at) {
  const permit=t.rights.findLast(r=>r.release===release);
  return Boolean(permit && !permit.revoked && permit.territory===territory && at<permit.end &&
    !t.claims.some(c=>c.subject===release && c.state==='disputed') &&
    t.mandates.some(m=>m.id===permit.mandate && !m.revoked && m.start<=at && at<m.end) &&
    permit.assets.some(a=>a.id===asset.id && a.sha256===asset.sha256));
}

export const rights={
  approvePreview:op('reviewer',({t,input,id,actor,at,fixture})=>{
    const c=get(t.candidates,input.candidate);
    distinct(actor,c.by);
    const p=get(t.projects,c.project), m=get(t.mandates,p.mandate);
    const accepted=get(t.deliverables,c.deliverable);
    check(!c.localMedia && accepted.brief===p.revision && !m.revoked && m.end>at && input.pin===c.pin && hash(c.assets)===hash(fixture.pins) &&
      fixture.verify() && !t.claims.some(r=>r.subject===c.release && r.state==='disputed'),'RIGHTS_HELD');
    const graph=verifyEdition(t,c,fixture);
    const permit={id,relationshipDigest:hash(graph),recordings:graph.recordings,evidence:graph.evidence,
      artist:p.artist,label:p.label,reviewer:actor.id,release:c.release,candidate:c.id,mandate:m.id,assets:c.assets,
      territory:'US',purpose:'synthetic-preview',end:Math.min(m.end,at+3600000),revoked:false};
    t.rights.push(permit);return permit;
  }),
  withdraw:op('reviewer',({t,input})=>{
    const permit=get(t.rights,input.permit);
    permit.revoked=true;return {id:permit.id,revoked:true};
  }),
};
