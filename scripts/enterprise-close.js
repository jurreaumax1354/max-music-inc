import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { operatorClients } from '../support/enterprise-rehearsal.js';
import { openStorage } from '../src/admin/storage.js';
import { exportStage } from '../src/governance/recovery-plan.js';
const root=process.env.MAX_MUSIC_ENTERPRISE_DIR;
const port=Number(process.env.PORT??3015);
if(!root || !Number.isInteger(port) || port<1 || port>65535)throw Error('Local rehearsal required');
const record=JSON.parse(readFileSync(process.argv[2],'utf8'));
const keys=JSON.parse(readFileSync(join(root,'authority.json'),'utf8'));
const {call,operator}=operatorClients('http://127.0.0.1:'+port,keys);
const statement=await call('finance','statement',{agreement:record.agreement,candidate:record.candidate});
await call('reviewer','closeStatement',{statement:statement.id});
const ticket=await call('support','ticket',{permit:record.permit});
await call('reviewer','resolveTicket',{ticket:ticket.id});
const recovery=await operator('recovery');
const {body:current}=await recovery('/enterprise/state');
const plan=await call('recovery','proposeRestore',{witness:current.tip});
await call('reviewer','authorizeStage',{plan:plan.id});
const {body:latest}=await recovery('/enterprise/state');
const staged=exportStage(openStorage(join(root,'enterprise')),process.argv[3],latest.tip);
console.log(JSON.stringify({statement:{id:statement.id,units:statement.units,pool:statement.pool,
  artist:statement.artist,label:statement.label,held:statement.held},ticket:ticket.id,
  revoked:record.permit,recovery:staged},null,2));
