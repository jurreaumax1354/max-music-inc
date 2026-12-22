import { createServer } from 'node:http';
import { once } from 'node:events';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import { initialize } from '../src/institution/local.js';
import { router } from '../src/enterprise/router.js';
import { client } from '../support/enterprise-rehearsal.js';

test('Independent authorities, sessions and record boundaries across three concurrent institutions',async t=>{
  const base=mkdtempSync(join(tmpdir(),'institutions-'));
  t.after(()=>rmSync(base,{recursive:true,force:true}));
  const sites=[];
  for(const [model,owner,operator] of [['max-owned','max','max'],['client-owned','label','label'],['max-managed','label','max']]){
    const institution='music-'+model;
    const root=join(base,institution);
    const {service,credentials}=initialize(root,{model,owner,operator,institution,delegation:'test'});
    const handle=router(service,credentials,institution);
    const server=createServer((req,res)=>handle(req,res,req.url)).listen(0,'127.0.0.1');
    await once(server,'listening');
    t.after(()=>server.close());
    const url='http://127.0.0.1:'+server.address().port;
    const keys=JSON.parse(readFileSync(join(root,'authority.json')));
    const request=client(url);
    const login=await request('/enterprise/login',{actor:'sponsor',key:keys.sponsor});
    assert.equal(login.status,200);
    const state=(await request('/enterprise/state')).body;
    assert.equal(state.tenant,institution);
    const command={op:'party',input:{kind:'artist',name:institution},revision:0,key:'local-order'};
    assert.equal((await request('/enterprise/action',command)).status,401);
    for(const op of ['trial','charge','subscription','checkout','purchase','payout','settle']){
      const denied=await request('/enterprise/action',{...command,op},state.csrf);
      assert.equal(denied.status,403);
    }
    const created=await request('/enterprise/action',command,state.csrf);
    assert.equal(created.status,200);
    assert.equal((await request('/enterprise/action',{...command,key:'new-order'},state.csrf)).status,409);
    sites.push({url,keys,request,cookie:login.cookie,party:created.body.data.id,state});
  }
  for(const a of sites)for(const b of sites)if(a!==b){
    const foreign=client(b.url);
    assert.equal((await foreign('/enterprise/login',{actor:'sponsor',key:a.keys.sponsor})).status,401);
    assert.equal((await fetch(b.url+'/enterprise/state',{headers:{Cookie:a.cookie}})).status,401);
    const result=await b.request('/enterprise/action',{op:'invite',input:{party:a.party,invitee:'artist'},
      revision:1,key:'foreign-id'},b.state.csrf);
    assert.equal(result.status,404);
    assert.deepEqual((await b.request('/enterprise/state')).body.records.parties.map(p=>p.id),[b.party]);
  }
});
