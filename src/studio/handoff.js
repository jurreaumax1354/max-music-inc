import { edition, verifyEdition } from '../identity/relationships.js';
import { hash } from '../recovery/ledger.js';
import { admitStudioMedia } from '../catalog/studio-candidate.js';
import { currentAsset, storedAssets } from '../media/intake.js';
import { check, get, project, operation as op } from '../enterprise/authority.js';
import { validateMetadata } from '../catalog/validation.js';
export const handoff={
  admit:op('editor',({t,input,id,actor,at,fixture})=>{
    const row=get(t.deliverables,input.deliverable), p=project(t,row.project,actor,at);
    const take=get(t.takes,row.take), localMedia=take.assets.some(a=>a.format);
    const intact=localMedia?take.assets.every(pin=>storedAssets(t).some(a=>a.id===pin.id&&a.sha256===pin.sha256&&
      currentAsset(a,storedAssets(t)))):fixture.verify();
    check(row.status==='accepted' && row.pin===input.pin && row.brief===p.revision &&
      intact && !validateMetadata(fixture.metadata).errors.length,'CANDIDATE_HELD',409);
    const existing=t.candidates.find(c=>c.deliverable===row.id);
    if(existing){
      check(!localMedia || (existing.title===input.title?.trim?.()&&existing.track===input.track?.trim?.()),'METADATA_CONFLICT',409);
      check(hash(input.works??null)===hash(existing.works??null),'WORK_CONFLICT',409);
      if(existing.relationshipDigest)verifyEdition(t,existing,fixture);
      return existing;
    }
    const release=localMedia?admitStudioMedia(t,p,take,row,input,actor):fixture.release.id;
    const candidate={id,project:p.id,release,localMedia,stage:row.stage,deliverable:row.id,
      pin:row.pin,...(localMedia?{title:input.title.trim(),track:input.track.trim()}:{}),assets:take.assets,by:actor.id,status:'restricted'};
    if(input.works!==undefined){
      check(Array.isArray(input.works),'INVALID_WORKS',422);
      candidate.works=input.works;
    }
    candidate.relationshipDigest=hash(edition(t,candidate,fixture));
    t.candidates.push(candidate);return candidate;
  }),
};
