import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { operatorClients, workflow } from '../support/enterprise-rehearsal.js';
const base='http://127.0.0.1:'+(process.env.PORT??3015);
const keys=JSON.parse(readFileSync(join(process.env.MAX_MUSIC_ENTERPRISE_DIR,'authority.json'),'utf8'));
const {call}=operatorClients(base,keys);
const run=await workflow(call)();
console.log(JSON.stringify({project:run.project.id,stage:run.stage.id,permit:run.permit.id,
  candidate:run.candidate.id,agreement:run.agreement.id,version:run.candidate.assets[0].id},null,2));
