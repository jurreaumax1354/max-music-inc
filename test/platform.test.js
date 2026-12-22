import {record} from '../src/governance/audit.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, mkdtempSync, rmSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {initialize} from '../src/institution/local.js';
import worker,{assets} from '../src/platform/worker.js';

test('default build serves composed shell, exact assets and closed private routes',async()=>{
  const config=JSON.parse(readFileSync('wrangler.jsonc'));
  assert.equal(config.main,'./src/platform/worker.js');
  assert.equal(config.assets.binding,'ASSETS');
  execFileSync('npm',['run','build']);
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
  for(const path of ['/assets/demo.js','/admin','/unknown'])assert.equal((await request(path)).status,404);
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
