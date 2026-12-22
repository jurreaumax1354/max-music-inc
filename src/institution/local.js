import { mkdirSync, lstatSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { openStorage, parseSnapshot, serialize } from '../admin/storage.js';
import { passwordRecord } from '../admin/session.js';
import { enroll, hash } from '../recovery/ledger.js';
import { check } from '../enterprise/authority.js';
import { plan } from './manifest.js';
import { service } from './service.js';

const roles=['sponsor','reviewer','recovery','producer','artist','label','finance','icv','editor',
  'listener','industry','support'];
const collections=['mandates','parties','invites','affiliations','claims','projects','qualifications','jobs',
  'stages','rights','opportunities','quotes','agreements','tickets','statements','adjustments','usage',
  'restore','receipts','events','orders','journal'];

export function initialize(root,definition,clock=Date.now) {
  const manifest=plan(definition);
  const path=join(root,'authority.json'), directory=join(root,'records');
  const created=mkdirSync(root,{recursive:true,mode:0o700});
  const info=lstatSync(root);
  check(info.isDirectory() && !(info.mode&0o077),'PRIVATE_DIRECTORY_REQUIRED');
  if(created){
    const keys=Object.fromEntries(roles.map(role=>[role,randomBytes(24).toString('base64url')]));
    writeFileSync(path,JSON.stringify(keys),{flag:'wx',mode:0o600});
    openStorage(directory)(s=>{
      const tenant={id:manifest.institution,manifest,members:roles,revision:0,bytes:0,cursor:0,totals:{},
        authority:hash(keys),...Object.fromEntries(collections.map(k=>[k,[]]))};
      s.enterprise={tenants:[tenant],actors:roles.map(role=>({id:role,tenant:tenant.id,role,active:true,
        ...(role==='listener'?{territory:'US'}:{})}))};
      enroll(s);
      s.audit.push({actor:'local',type:'initialized',tenant:tenant.id,at:new Date(clock()).toISOString()});
    });
  }
  check(lstatSync(path).isFile() && !(lstatSync(path).mode&0o077) &&
    existsSync(join(directory,'catalog.json')),'MISSING_AUTHORITY');
  const keys=JSON.parse(readFileSync(path,'utf8'));
  const store=openStorage(directory,{reuseLedgerReads:true});
  store.read(s=>{
    const t=s.enterprise.tenants[0];
    check(t.manifest.digest===manifest.digest && t.authority===hash(keys),'INSTANCE_MISMATCH');
  });
  const credentials=new Map(roles.map(role=>[role,passwordRecord(keys[role])]));
  return {service:service(store,clock),credentials,store};
}

// Deliberately cannot replace live state. Output has neither credentials nor a live witness.
export function restrictedCopy(store,checkpoint,path) {
  return store.read(s=>{
    const t=s.enterprise.tenants[0];
    const row=t.restore.find(x=>x.id===checkpoint);
    check(row?.approved && t.revision===row.revision+2,'CHECKPOINT_HELD');
    const data=serialize({...s,recoveryHold:true});
    check(parseSnapshot(data).recoveryHold,'INVALID_COPY');
    writeFileSync(path,data,{mode:0o600,flag:'wx',flush:true});
    return hash(data);
  });
}
