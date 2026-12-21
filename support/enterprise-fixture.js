import { fixtureFrontier } from '../src/governance/coordinated-recovery.js';
import { mkdirSync, readFileSync, writeFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { openStorage } from '../src/admin/storage.js';
import { seed } from '../src/listen/fixtures.js';
import { enroll } from '../src/recovery/ledger.js';
import { verifiedPreview } from '../src/media/versions.js';
import { validateMetadata } from '../src/catalog/validation.js';
import { horizon } from '../src/listen/room-config.js';
import { checkArtwork } from '../src/listen/room-config.js';
import { search } from '../src/platform/discovery.js';
import { passwordRecord } from '../src/admin/session.js';

export const roles=['sponsor','reviewer','artist','label','producer','icv','editor','finance','support','recovery','observer'];
const tables=['mandates','parties','invites','affiliations','claims','projects','qualifications','jobs','takes','stages',
  'deliverables','candidates','rehearsals','rights','opportunities','quotes','agreements','tickets','statements',
  'adjustments','usage','restore','receipts'];

export async function initialize(root) {
  const created=mkdirSync(root,{recursive:true,mode:0o700});
  const path=join(root,'authority.json');
  if(statSync(root).mode&0o077)throw Error('Private fixture root required');
  if(created) {
    openStorage(join(root,'catalog'))(seed);
    openStorage(join(root,'library'))(s=>{s.listeners=[];});
    const actors=[], keys={};
    const tenants=['horizon','other','third'].map((id,index)=>{
      const tenant={id,revision:0,bytes:0,members:[],...Object.fromEntries(tables.map(k=>[k,[]]))};
      for (const role of index?['sponsor','artist']:roles) {
        const name=index?id+'-'+role:role;
        const password=randomBytes(24).toString('base64url');
        keys[name]=password;
        actors.push({id:name,role,tenant:id,active:true});
        tenant.members.push(name);
      }
      return tenant;
    });
    openStorage(join(root,'enterprise'))(s=>{
      s.enterprise={actors,tenants};
      enroll(s);
      s.audit.push({actor:'fixture',type:'initialized',at:new Date().toISOString()});
    });
    writeFileSync(path,JSON.stringify(keys),{flag:'wx',mode:0o600});
  }
  if(statSync(path).mode&0o077)throw Error('Private authority file required');
  const credentials=new Map(Object.entries(JSON.parse(readFileSync(path,'utf8'))).map(([id,key])=>[id,passwordRecord(key)]));
  const catalog=openStorage(join(root,'catalog'));
  const release=catalog.read(s=>s.releases.find(([,r])=>r.provenance.reference===horizon.featured)[1]);
  const pins=release.media.map(({id,sha256})=>({id,sha256}));
  const metadata={submissionKey:'enterprise-handoff',provenance:{source:'synthetic',reference:'wp014-preview'},
    parties:[{id:'artist',name:'Sora Vale'}],
    release:{title:release.title,type:'ep',artistIds:['artist']},
    tracks:release.recordings.map((r,i)=>({position:i+1,title:r.title,artistIds:['artist']}))};
  if(validateMetadata(metadata).errors.length)throw Error('Fixture metadata invalid');
  const cover=readFileSync(new URL('../src/listen/art/9.jpg',import.meta.url));
  await checkArtwork(cover);
  return {
    credentials,store:openStorage(join(root,'enterprise'),{reuseLedgerReads:true}),catalog,
    fixture:{pins,release,metadata,search,frontier:()=>fixtureFrontier(root),verify:()=>catalog.read(s=>pins.every(pin=>{
      const asset=s.assets.find(a=>a.id===pin.id);
      return asset?.sha256===pin.sha256 && verifiedPreview(s,asset);
    }))},
  };
}
