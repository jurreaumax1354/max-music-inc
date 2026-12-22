import {record} from '../src/governance/audit.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {cpSync,writeFileSync,readdirSync,readFileSync, mkdtempSync, rmSync} from 'node:fs';
import {execFileSync,spawnSync} from 'node:child_process';
import {initialize} from '../src/institution/local.js';
import worker,{assets} from '../src/platform/worker.js';

test('default build serves composed shell, exact assets and closed private routes',async()=>{
  const config=JSON.parse(readFileSync('wrangler.jsonc'));
  const pkg=JSON.parse(readFileSync('package.json'));
  assert.equal(config.name,'max-music-inc');
  assert.equal(config.name,pkg.name);
  assert.equal(config.build.command,'npm run build');
  assert.equal(pkg.scripts.build,'node scripts/build-platform.js');
  assert.equal(pkg.scripts['build:platform'],pkg.scripts.build);
  assert.equal(config.assets.directory,'./.platform-build/public');
  assert.equal(config.main,'./src/platform/worker.js');
  assert.equal(config.assets.binding,'ASSETS');
  execFileSync('npm',['run','build']);
  const manifest=JSON.parse(readFileSync('.platform-build/manifest.json'));
  const files=readdirSync(config.assets.directory,{recursive:true,withFileTypes:true})
    .filter(entry=>entry.isFile()).map(entry=>entry.parentPath+'/'+entry.name);
  assert.equal(files.length,19);
  assert.deepEqual(Object.keys(manifest).sort(),[...assets.values()].sort());
  for(const [path,meta] of Object.entries(manifest)){
    const bytes=readFileSync(config.assets.directory+path);
    assert.equal(bytes.length,meta.bytes);
    assert.equal(createHash('sha256').update(bytes).digest('hex'),meta.sha256);
  }
  const request=(path,method='GET')=>worker.fetch(new Request('https://local.invalid'+path,{method}),{
    ASSETS:{fetch:req=>new Response(readFileSync(config.assets.directory+new URL(req.url).pathname))}
  });
  for(const path of assets.keys())assert.equal((await request(path)).status,200,path);
  const html=await (await request('/listen')).text();
  assert.match(html,/MAX MUSIC INC. · Listen/);
  assert.match(html,/id="institution"/);
  assert.doesNotMatch(html,/demo\.js|Technology demonstration/);
  assert.equal((await request('/')).headers.get('location'),'https://local.invalid/listen');
  assert.equal((await request('/enterprise')).headers.get('location'),'https://local.invalid/listen#studio');
  assert.equal((await request('/studio')).headers.get('location'),'https://local.invalid/listen#studio');
  for(const path of ['/demo','/admin/users','/assets/demo.js','/admin','/unknown'])assert.equal((await request(path)).status,404);
  assert.equal((await request('/enterprise/state')).status,503);
  assert.equal((await request('/listen/action','POST')).status,503);
});

test('no payment or premium commands; queue and revisions remain unchanged',t=>{
  const root=mkdtempSync('/tmp/music-free-');
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const {service,store}=initialize(root+'/instance',{institution:'music',owner:'max',operator:'max',model:'max-owned'});
  for(const who of ['listener','finance','sponsor']){
    const {revision,allowed}=service.state(who);
    for(const op of ['charge','subscribe','purchase','payout','settle','checkout','payment','trial','invoice','offer','signOrder']){
      assert.ok(!allowed.includes(op));
      assert.throws(()=>service.execute(who,{op,input:{action:'start'},key:'synthetic',revision}),/ACTION_DENIED|PAYMENT_DISABLED/);
    }
    assert.equal(service.state(who).revision,revision);
  }
  const t0=store.read(s=>s.enterprise);
  assert.ok(t0.actors.every(a=>a.subscription===undefined));
  assert.deepEqual(t0.tenants[0].events,[]);
  store(s=>{
    s.enterprise.tenants[0].events.push({id:'old',type:'trial',sequence:1});
    record(s,'support','fixture_restore',Date.now(),{tenant:'music'});
  });
  assert.throws(()=>service.execute('support',{op:'processEvents',input:{event:'old'},
    key:'restored-job',revision:service.state('support').revision}),/EVENT_QUARANTINED/);
  assert.ok(store.read(s=>s.enterprise.actors.every(a=>!a.subscription)));
});

test('Worker forwards private requests unchanged and contains backend failure',async()=>{
  const req=new Request('https://local.invalid/listen/audio?id=synthetic',{headers:{Range:'bytes=0-3'}});
  for(const PLATFORM of [undefined,{fetch(){throw Error('offline');}}]){
    const refused=await worker.fetch(req,{PLATFORM});
    assert.equal(refused.status,503);
    assert.equal(refused.headers.get('cache-control'),'no-store');
  }
  const result=await worker.fetch(req,{PLATFORM:{fetch(request){
    assert.equal(request.headers.get('range'),'bytes=0-3');
    return new Response('RIFF',{status:206});
  }}});
  assert.equal(result.status,206);
  assert.equal(await result.text(),'RIFF');
});

test('authentication budget contains bursts, recovers and isolates realms',async()=>{
  const {authBudget}=await import('../src/platform/limits.js');
  let at=0;
  const admit=authBudget(()=>at),headers=new Map();
  const res={setHeader:(k,v)=>headers.set(k,v)};
  for(let i=0;i<32;i++)assert.ok(admit(res));
  assert.equal(admit(res),false);
  assert.equal(headers.get('Retry-After'),'60');
  assert.ok(authBudget(()=>at)(res));
  at=60000;
  assert.ok(admit(res));
});

test('wrong Worker, asset root, stale demo commands and CI overrides fail closed',t=>{
  const cwd=mkdtempSync('/tmp/music-build-');
  t.after(()=>rmSync(cwd,{recursive:true,force:true}));
  for(const file of ['src','scripts','package.json','wrangler.jsonc','wrangler.demo.jsonc']){
    cpSync(file,cwd+'/'+file,{recursive:true});
  }
  const run=(cmd,args)=>spawnSync(cmd,args,{cwd,encoding:'utf8',env:{...process.env,CI:'true'}});
  const demo=JSON.parse(readFileSync('wrangler.demo.jsonc'));
  for(const [cmd,args] of [['npm',['run','build:demo']],['node',['scripts/build-demo.js']]]){
    const result=run(cmd,args);
    assert.notEqual(result.status,0);
    assert.match(result.stderr,/WP020 is local-only/);
  }
  assert.equal(demo.build.command,'node scripts/build-demo.js');
  const canonical=JSON.parse(readFileSync('wrangler.jsonc'));
  for(const change of [{name:demo.name},{main:demo.main},{assets:demo.assets},{build:demo.build}]){
    writeFileSync(cwd+'/wrangler.jsonc',JSON.stringify({...canonical,...change}));
    const result=run('node',['scripts/build-platform.js']);
    assert.notEqual(result.status,0);
    assert.match(result.stderr,/Canonical Worker configuration mismatch/);
  }
  assert.ok(!readdirSync(cwd).includes('.wp020-build'));
});
