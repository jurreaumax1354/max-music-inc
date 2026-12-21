import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/demo/worker.js';

const site='https://demo.example';
const request=(path,options)=>new Request(site+path,options);

test('demo routes reject private paths, nonpublic assets and all writes before the binding', async()=>{
  let calls=0;
  const env={ASSETS:{fetch:()=>{calls++; return new Response('private');}}};
  for(const path of ['/admin','/enterprise','/enterprise/api','/listen/media','/listen/login','/assets/.env','/assets/demo.js.map','/index.html','/health','/robots.txt','/assets%2fdemo.js']){
    assert.equal((await worker.fetch(request(path),env)).status,404,path);
  }
  for(const method of ['POST','PUT','OPTIONS','DELETE']) {
    const response=await worker.fetch(request('/listen',{method}),env);
    assert.equal(response.status,405);
    assert.equal(response.headers.get('allow'),'GET, HEAD');
  }
  assert.equal(calls,0);
});

test('worker maps public paths without forwarding visitor state and protects successful responses and failures',async()=>{
  const paths=[];
  const env={ASSETS:{fetch(req){
    paths.push([new URL(req.url).pathname,new URL(req.url).search,req.method]);
    assert.equal(req.headers.has('cookie'),false);
    const status=req.url.endsWith('index.html')?200:302;
    return new Response(req.method==='HEAD'?null:'fixture',{status,headers:{
      'Set-Cookie':'not-public=1','Access-Control-Allow-Origin':'*','Location':'/private'
    }});
  }}};
  const responses=[];
  for(const path of ['/','/listen','/studio','/workflow']){
    const r=await worker.fetch(request(path+'?user=ignored',{headers:{Cookie:'session=ignored'}}),env);
    responses.push(r);
    assert.equal(r.status,200);
    assert.equal(await r.text(),'fixture');
  }
  const head=await worker.fetch(request('/listen',{method:'HEAD'}),env);
  assert.equal(head.status,200);
  assert.equal(await head.text(),'');
  assert.deepEqual(paths,[...Array(4).fill(['/index.html','','GET']),['/index.html','','HEAD']]);
  const failed=await worker.fetch(request('/assets/cover-1.svg'),env);
  assert.equal(failed.status,503);
  assert.equal(await failed.text(),'Demonstration asset unavailable');
  const deny=await worker.fetch(request('/admin'),env);
  const exception=await worker.fetch(request('/'),{ASSETS:{fetch(){throw new Error('private detail');}}});
  assert.equal(exception.status,503);
  assert.equal(await exception.text(),'Demonstration asset unavailable');
  for(const r of [...responses,head,failed,deny,exception]){
    assert.match(r.headers.get('Content-Security-Policy'),/frame-ancestors 'none'/);
    assert.equal(r.headers.get('X-Content-Type-Options'),'nosniff');
    assert.equal(r.headers.get('Referrer-Policy'),'no-referrer');
    assert.match(r.headers.get('X-Robots-Tag'),/noindex/);
    assert.equal(r.headers.get('Cache-Control'),'no-store');
    for(const key of ['Set-Cookie','Access-Control-Allow-Origin','Location'])assert.equal(r.headers.has(key),false);
  }
});
