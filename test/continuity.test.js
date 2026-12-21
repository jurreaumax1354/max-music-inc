import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID, generateKeyPairSync, sign } from 'node:crypto';
import { readFileSync, writeFileSync, unlinkSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { setup } from '../support/listener.js';
import { openStorage, witnessPath } from '../src/admin/storage.js';
import { sessionStore } from '../src/admin/session.js';
import { snapshot, stage, recover } from '../src/listen/recovery.js';
import { validate } from '../src/listen/continuity.js';
import { changeRelease } from '../src/catalog/rights.js';
import { register } from '../src/media/assets.js';

const preferences = { volume:0.4, muted:false, repeat:true, shuffle:false };
const pair = () => generateKeyPairSync('ed25519');
const signed = (key, plan) => sign(null, Buffer.from(JSON.stringify(plan)), key);
async function fixture(t) {
  const env = await setup(t);
  const library = join(env.dir, 'library');
  const user = env.client();
  const login = { name:'summer', password:randomUUID() };
  await user.action('create', login);
  const { releases } = await user.state();
  const [one,two] = releases[0].tracks;
  const resume = { current:one.id, version:one.version, position:11, queue:[two.id,one.id] };
  await user.action('context', { preferences, resume });
  const { id } = (await user.action('new', { title:'Sunrise' })).lists[0];
  await user.action('add', { id, track:one.id });
  const { privateKey, publicKey } = pair();
  const pem = publicKey.export({format:'pem',type:'spki'});
  const copy = snapshot(library, pem);
  const restore = () => recover(library, copy, signed(privateKey,stage(library,copy)));
  return { ...env, library, user, login, releases, resume, copy, privateKey, restore, id };
}

test('restart restores paused context and preferences; duplicate/conflicting writes rejected; account switch isolated', async t => {
  const {user,login,restart,resume,id} = await fixture(t);
  assert.equal((await user.audio(resume.version,'bytes=0-20')).status,206);
  const { revision } = await user.state();
  const change = { revision,id,title:'New' };
  await user.action('rename',change);
  await user.action('rename',change,409);
  await user.action('rename',{ ...change,title:'Other' },409);
  await restart();
  await user.action('login',login);
  const state = await user.state();
  assert.deepEqual(state.recent,[resume.current]);
  assert.deepEqual(state.context,{ preferences,resume });
  assert.equal(state.listener.lists[0].title,'New');
  await user.action('logout');
  await user.action('new',{title:'Stale'},401);
  await user.action('create',{...login,name:'autumn'});
  assert.deepEqual((await user.state()).listener.lists,[]);
  assert.deepEqual((await user.state()).recent,[]);
  assert.equal((await user.state()).context.resume,null);
  await restart('GB');
  await user.action('login',login);
  assert.equal((await user.state()).context.resume,null);
});

test('corrupt, missing, duplicate, orphan, reordered, wrong owner and missing audit evidence block staging',async t=>{
  const {library,copy,user,id,resume} = await fixture(t);
  const file = join(witnessPath(library),'head.json');
  const original = readFileSync(file);
  assert.doesNotMatch(JSON.stringify([copy,await user.action('export')]),/password|salt|hash|csrf|session|role/);
  for (const change of [
    a=>a.lists[0].tracks.pop(), a=>a.lists[0].tracks.push(resume.current),
    a=>a.lists[0].tracks.push(randomUUID()), a=>a.resume.queue.reverse(),
    a=>a.id=randomUUID(), a=>a.role='Administrator', (a,c)=>c.listeners.pop()
  ]) {
    const c = structuredClone(copy);
    change(c.listeners[0],c);
    assert.throws(()=>stage(library,c),/SNAPSHOT_CONFLICT/);
  }
  const data=JSON.parse(original).data;
  for (const change of [a=>a.lists[0].tracks.push(resume.current),a=>a.tracks.push(id),
    a=>a.id=randomUUID(),a=>a.role='Administrator',a=>a.lists.push(a.lists[0])]) {
    const d=structuredClone(data);
    change(d.listeners[0]);
    assert.throws(()=>validate(d),/INVALID_LISTENER_STATE/);
  }
  writeFileSync(file,'{');
  assert.throws(()=>stage(library,copy));
  unlinkSync(file);
  assert.throws(()=>stage(library,copy),/ENOENT/);
});

test('older snapshot plus verified head restores missing library; signature, replay, epoch and expiry enforced',async t=>{
  const {user,library,login,copy,privateKey,restore,id,restart} = await fixture(t);
  const before = stage(library,copy);
  await user.action('rename',{id,title:'Later'});
  assert.throws(()=>recover(library,copy,signed(privateKey,before)),/APPROVAL_REQUIRED/);
  const plan=stage(library,copy);
  assert.throws(()=>recover(library,copy,signed(pair().privateKey,plan)),/APPROVAL_REQUIRED/);
  assert.equal(restore().later,1);
  assert.equal((await user.state()).listener,null);
  await user.action('new',{title:'Stale'},401);
  assert.throws(()=>recover(library,copy,signed(privateKey,plan)),/APPROVAL_REQUIRED/);
  unlinkSync(join(library,'catalog.json'));
  const result=restore();
  assert.equal(result.later,2);
  await restart();
  await user.action('login',login);
  assert.equal((await user.state()).listener.lists[0].title,'Later');
  assert.equal(openStorage(library).read(d=>d.audit.filter(e=>e.type==='listener_recovered').length),2);
  const sessions=sessionStore('test','/listen');
  const cookie=sessions.issue(undefined,{domain:'listener'}).split(';')[0];
  t.mock.method(Date,'now',()=>Number.MAX_SAFE_INTEGER);
  assert.equal(sessions.read({headers:{cookie}}).active,undefined);
});

for (const action of ['deactivate','requestDeletion']) test(action+' blocks other sessions, re-registration and recovery access',async t=>{
  const {user,client,login,restore,library,restart,resume}=await fixture(t);
  const other=client();
  await other.action('login',login);
  await user.action(action);
  assert.equal((await other.audio(resume.version)).status,401);
  await other.action('export',{},401);
  restore();
  await restart();
  await user.action('login',login,401);
  await user.action('create',login,401);
  assert.equal(openStorage(library).read(d=>d.listeners[0].lists[0].tracks[0]),resume.current);
});

for (const event of ['removed','revoked','replaced']) test(event+' recording cannot resume after reconciliation',async t=>{
  const {catalog,restore,login,user,resume,releases}=await fixture(t);
  assert.equal((await user.audio(resume.version,'bytes=0-20')).status,206);
  const today=new Date().toISOString().slice(0,10);
  catalog(data=>{
    const r=new Map(data.releases).get(releases[0].id);
    const audit=(type,fields)=>data.audit.push({actor:'test-editor',at:new Date().toISOString(),type,...fields});
    if(event==='removed') data.keys=data.keys.filter(([key])=>key!==r.provenance.reference);
    if(event==='revoked') {
      const form=new URLSearchParams({revision:r.revision,decision:'REVOKED',rationale:'Fixture revoked'});
      assert.equal(changeRelease(r,'decide',form,'test-reviewer',today),undefined);
      audit('decide',{releaseId:r.id,state:r.rightsStatus});
    }
    if(event==='replaced') {
      // Stay within the existing aggregate WP006 limit.
      const bytes=Buffer.from(data.originals[resume.version],'base64').subarray(0,160044);
      bytes.writeUInt32LE(bytes.length-8,4);
      bytes.writeUInt32LE(bytes.length-44,40);
      bytes[49]^=1;
      const fields=new Map(Object.entries({recording:resume.current,release:r.id,version:resume.version,
        revision:String(r.revision),reason:'Test',synthetic:'yes',audio:{name:'fixture.wav',bytes}}));
      assert(register(data,fields,'test-editor',today,audit,'replace').location);
    }
  });
  restore();
  await user.state();
  await user.action('login',login);
  assert.equal((await user.state()).context.resume,null);
  assert.deepEqual((await user.state()).recent,[]);
  assert.equal((await user.audio(resume.version)).status,403);
});

for (const mode of ['write','recover']) test('SIGKILL during '+mode+' leaves commit fence; no silent activation', async t=>{
  const {library,copy,privateKey,stop}=await fixture(t);
  await stop();
  const proof=signed(privateKey,stage(library,copy));
  const file=join(library,'catalog.json');
  const original=readFileSync(file);
  // Kill the disposable process after witness rename, before replacing the live file.
  const child=spawnSync(process.execPath,['--input-type=module','-e',`
    import fs from 'node:fs';
    import {syncBuiltinESMExports} from 'node:module';
    import {openStorage} from './src/admin/storage.js';
    import {recover} from './src/listen/recovery.js';
    const {path,copy,proof,mode}=JSON.parse(fs.readFileSync(0));
    const rename=fs.renameSync;
    fs.renameSync=(from,to)=>{
      rename(from,to);
      if(to.endsWith('/head.json')) process.kill(process.pid,'SIGKILL');
    };
    syncBuiltinESMExports();
    if(mode==='write') openStorage(path)(data=>{
      data.listeners[0].lists[0].title='Interrupted';
      data.audit.push({actor:data.listeners[0].id,type:'library_rename',at:new Date().toISOString()});
    });
    else recover(path,copy,Buffer.from(proof,'base64'));
  `],{input:JSON.stringify({path:library,copy,mode,proof:proof.toString('base64')})});
  assert.equal(child.signal,'SIGKILL',child.stderr.toString());
  assert.deepEqual(readFileSync(file),original);
  assert(existsSync(join(witnessPath(library),'pending')));
  assert.throws(()=>openStorage(library),/AUTHORITY_MISMATCH/);
  assert.throws(()=>stage(library,copy),/WRITER_ACTIVE/);
});
