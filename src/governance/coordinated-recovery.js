import { authenticAsset, inspectMedia } from '../media/intake.js';
import { openStorage, parseSnapshot, serialize } from '../admin/storage.js';
import { check } from '../enterprise/authority.js';
import { enroll, hash, projection, seal, verifyLedger } from '../recovery/ledger.js';
import { verifyMedia } from '../recovery/media.js';
import { validate } from '../listen/continuity.js';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const domains=['catalog','library','enterprise'];
function read(root,name) {
  const dir=join(root,name);
  check(existsSync(join(dir,'catalog.json')),'MISSING_STORE',409);
  return openStorage(dir).read(s=>s);
}
const pin=s=>({digest:hash(s),sequence:s.ledger?.sequence??s.audit.length,tip:s.ledger?.tip??null});
export function fixtureFrontier(root) {
  return Object.fromEntries(domains.slice(0,2).map(name=>[name,pin(read(root,name))]));
}
const put=(path,data)=>writeFileSync(path,data,{mode:0o600,flag:'wx',flush:true});
function verifyEnterpriseMedia(s){
  for(const t of s.enterprise.tenants)for(const asset of t.media??[]){
    check(authenticAsset(asset),'ENTERPRISE_MEDIA_INTEGRITY',409);
    const bytes=Buffer.from(asset.data,'base64');
    check(bytes.length===asset.bytes&&hash(inspectMedia(asset.format,bytes))===hash(asset.metadata),'ENTERPRISE_MEDIA_METADATA',409);
  }
}

export function stageCoordinated(root,target,currentReceipt,fail=()=>{}) {
  // The local operator stops writers or the two monotonic frontier reads must agree.
  // Re-read all stores before publishing completion; a completed stage never boots.
  const snapshots=Object.fromEntries(domains.map(name=>[name,read(root,name)]));
  const enterprise=snapshots.enterprise;
  const approval=enterprise.audit.at(-1);
  const plan=enterprise.enterprise.tenants.flatMap(t=>t.restore)
    .find(p=>p.approval===approval?.receipt);
  check(approval?.type==='authorizeStage'&&enterprise.ledger.tip===currentReceipt&&
    plan?.frontier&&plan.state==='approved-stage','STALE_COORDINATED_RECEIPT',409);
  check(hash(plan.frontier)===hash(Object.fromEntries(domains.slice(0,2).map(n=>[n,pin(snapshots[n])]))),
    'FRONTIER_CHANGED',409);
  verifyMedia(snapshots.catalog);
  validate(snapshots.library);
  verifyEnterpriseMedia(enterprise);
  const source=Object.fromEntries(domains.map(n=>[n,pin(snapshots[n])]));
  mkdirSync(target,{mode:0o700});
  fail('created');
  const digests={};
  for(const name of domains) {
    const s=snapshots[name];
    if(name==='library') for(const user of s.listeners) {delete user.salt;delete user.hash;}
    if(name==='catalog') s.staff=[];
    s.recoveryHold='coordinated-operator-review';
    if(!s.ledger)enroll(s);
    const start=s.audit.length;
    s.audit.push({actor:'coordinated-stage',type:'restricted_export',at:approval.at,receipt:currentReceipt});
    seal(s,start);
    const payload=serialize(s);
    digests[name]=hash(payload);
    put(join(target,name+'.json'),payload);
    fail('wrote-'+name);
  }
  check(domains.every(n=>hash(pin(read(root,n)))===hash(source[n])),'FRONTIER_CHANGED',409);
  const receipt={restricted:true,approval:currentReceipt,source,digests};
  put(join(target,'restricted.json'),JSON.stringify(receipt));
  return receipt;
}

export function verifyCoordinated(target,expected) {
  const receipt=JSON.parse(readFileSync(join(target,'restricted.json'),'utf8'));
  check(expected&&hash(receipt)===expected&&receipt.restricted,'MANIFEST_UNTRUSTED',409);
  const snapshots={};
  for(const name of domains){
    const payload=readFileSync(join(target,name+'.json'),'utf8');
    check(hash(payload)===receipt.digests[name],'SNAPSHOT_TAMPERED',409);
    const s=parseSnapshot(payload);
    verifyLedger(s);
    check(s.recoveryHold==='coordinated-operator-review'&&
      s.audit.at(-1)?.projection===projection(s)&&s.audit.at(-1).receipt===receipt.approval,'RECOVERY_HOLD_REQUIRED',409);
    snapshots[name]=s;
  }
  verifyMedia(snapshots.catalog);
  verifyEnterpriseMedia(snapshots.enterprise);
  return {receipt,snapshots};
}
