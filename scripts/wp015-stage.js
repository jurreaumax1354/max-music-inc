import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { operatorClients } from '../support/enterprise-rehearsal.js';
import { stageCoordinated, verifyCoordinated } from '../src/governance/coordinated-recovery.js';
import { hash } from '../src/recovery/ledger.js';

if(!['development','test'].includes(process.env.NODE_ENV??'development'))throw Error('Local only');
const root=process.env.MAX_MUSIC_ENTERPRISE_DIR, path=process.argv[2], port=Number(process.env.PORT??3015);
if(!root||!path||!Number.isInteger(port)||port<1||port>65535)throw Error('Local fixture root, loopback port and new output path required');
const keys=JSON.parse(readFileSync(join(root,'authority.json'),'utf8'));
const {call,operator}=operatorClients('http://127.0.0.1:'+port,keys);
const recovery=await operator('recovery');
const {body:before}=await recovery('/enterprise/state');
const plan=await call('recovery','proposeRestore',{witness:before.tip,coordinated:true});
await call('reviewer','authorizeStage',{plan:plan.id});
const {body:after}=await recovery('/enterprise/state');
const receipt=stageCoordinated(root,path,after.tip);
const trustedManifest=hash(receipt);
const verification=verifyCoordinated(path,trustedManifest);
console.log(JSON.stringify({trustedManifest,receipt,holds:Object.fromEntries(Object.entries(verification.snapshots)
  .map(([key,s])=>[key,s.recoveryHold])),sessionsRestored:false},null,2));
