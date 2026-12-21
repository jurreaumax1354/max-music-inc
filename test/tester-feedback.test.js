import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { testerHandler } from '../src/tester/server.js';
import { profiles } from '../src/tester/profiles.js';

test('tester sessions scope roles and feedback to the authenticated account',async t=>{
  let handle;
  const server=createServer((req,res)=>handle(req,res)).listen(0,'127.0.0.1');
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  await once(server,'listening');
  const origin='http://127.0.0.1:'+server.address().port;
  const names=[...Object.keys(profiles),'listener-other'];
  handle=testerHandler(origin,names.map(name=>({name,profile:name==='listener-other'?'listener':name,password:'synthetic-invite-'+name})));
  const get=(cookie='',path='/tester/api')=>fetch(origin+path,{headers:{cookie}});
  const post=(data,{cookie='',csrf='',from=origin}={})=>fetch(origin+'/tester/api',{
    method:'POST',headers:{cookie,origin:from,'x-tester-csrf':csrf,'content-type':'application/json'},body:JSON.stringify(data),
  });
  const credentials=name=>({operation:'sign-in',name,password:'synthetic-invite-'+name});
  assert.equal((await get()).status,401);
  assert.equal((await post(credentials('listener'),{from:'https://other.example'})).status,403);
  assert.equal((await post({...credentials('listener'),password:'incorrect'})).status,401);
  const sessions=[];
  for(const name of names){
    const login=await post(credentials(name));
    assert.equal(login.status,200);
    const set=login.headers.get('set-cookie');
    assert.match(set,/HttpOnly; SameSite=Strict; Path=\/tester/);
    assert.equal(login.headers.has('access-control-allow-origin'),false);
    const cookie=set.split(';')[0];
    const state=await (await get(cookie)).json();
    assert.equal(state.profile,name==='listener-other'?'listener':name);
    sessions.push({cookie,csrf:state.csrf});
  }
  const [a,b,,,other]=sessions;
  const note={operation:'submit',feature:profiles.listener.features[0],expected:'Release visible',actual:'Artwork missing',classification:'bug',steps:'Open the release',evidence:'Synthetic desktop run'};
  assert.equal((await post(note,{...a,csrf:b.csrf})).status,403);
  assert.equal((await post(note,b)).status,400);
  assert.equal((await post({...note,profile:'strategy',status:'reviewed'},a)).status,400);
  assert.equal((await post({...note,expected:'x'.repeat(9000)},a)).status,400);
  const response=await post(note,a);
  assert.equal(response.status,201);
  const submission=await response.json();
  assert.equal(submission.profile,'listener');
  assert.equal(submission.status,'submitted');
  assert.ok(Number.isFinite(Date.parse(submission.submittedAt)));
  assert.deepEqual((await (await get(a.cookie)).json()).submissions,[submission]);
  for(const session of [b,other]){
    assert.deepEqual((await (await get(session.cookie)).json()).submissions,[]);
    assert.equal((await get(session.cookie,'/tester/api/'+submission.id)).status,404);
  }
  assert.equal((await get(a.cookie,'/tester/review')).status,404);
  assert.equal((await post({operation:'sign-out'},a)).status,200);
  assert.equal((await get(a.cookie)).status,401);
});
