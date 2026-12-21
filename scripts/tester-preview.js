import { randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { testerHandler } from '../src/tester/server.js';
import { profiles } from '../src/tester/profiles.js';

if (!['development','test'].includes(process.env.NODE_ENV??'development')) throw Error('Local only');
const port=Number(process.env.TESTER_PORT??3023);
if (!Number.isInteger(port)||port<1||port>65535) throw Error('Invalid TESTER_PORT');
const origin='http://127.0.0.1:'+port;
const accounts=[...Object.keys(profiles), 'listener-second'].map(name=>({
  name,profile:name==='listener-second'?'listener':name,password:randomBytes(24).toString('base64url'),
}));
const handle=testerHandler(origin, accounts);
createServer(handle).listen(port,'127.0.0.1',()=>{
  const dir=mkdtempSync(join(tmpdir(),'max-music-testers-'));
  writeFileSync(join(dir,'invites.json'),JSON.stringify(accounts),{mode:0o600,flag:'wx'});
  console.log('Local tester workspace: '+origin+'/tester');
  console.log('Private synthetic invitations: '+join(dir,'invites.json'));
});
