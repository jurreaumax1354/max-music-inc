import { check } from '../enterprise/authority.js';
import { checksum } from '../media/wave.js';
import { limits } from '../infra/capabilities.js';

// Count retained binary payloads, not base64/JSON overhead. Returning a desk
// snapshots its unchanged predecessors too: one receipt is still one output.
export function mediaUsage(t) {
  const seen=new Map();
  let total=0;
  function add(id,asset,length){
    check(id && typeof asset.data==='string','MEDIA_ACCOUNTING_HELD');
    const raw=Buffer.from(asset.data,'base64');
    check(raw.length===length && checksum(raw)===asset.sha256,'MEDIA_ACCOUNTING_HELD');
    if(seen.has(id)){
      check(seen.get(id)===asset.sha256,'MEDIA_ACCOUNTING_HELD');
      return;
    }
    seen.set(id,asset.sha256);
    total+=raw.length;
  }
  for(const item of t.uploads??[])add(item.id,item,item.bytes);
  for(const item of t.media??[])add(item.id,item,item.bytes);
  for(const project of t.projects){
    for(const desks of [project.desks,...(project.history??[]).map(row=>row.outputs)]){
      for(const item of Object.values(desks??{})){
        if(item.file)add(item.receipt,item.file,item.file.size);
      }
    }
  }
  return total;
}

export function reconcileMedia(t,before) {
  const measured=mediaUsage(t);
  // A legacy overage must not prevent revocation or recovery.
  check(measured<=limits.bytes || measured===before,'QUOTA_EXHAUSTED',409);
  t.bytes=measured;
  return measured;
}
