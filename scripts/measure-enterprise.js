import { performance } from 'node:perf_hooks';
import { randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';
import { client } from '../support/enterprise-rehearsal.js';

const port=Number(process.env.PORT??3015);
assert(Number.isInteger(port) && port>0 && port<=65535);
const base='http://127.0.0.1:'+port;
const user=client(base);
const {cookie}=await user('/listen/action',{action:'create',name:'bench-'+randomUUID().slice(0,8),password:randomUUID()});
const state=(await user('/listen/state')).body;
const track=state.releases.find(r=>r.title==='Violet Hour').tracks[0];
assert(track.version);
const p95=values=>Math.round(values.toSorted((a,b)=>a-b)[Math.ceil(values.length*.95)-1]*100)/100;
async function time(path,options,status) {
  const begin=performance.now();
  const result=await fetch(base+path,options);
  assert.equal(result.status,status);
  await result.arrayBuffer();
  return performance.now()-begin;
}
const search=[];
for(let i=0;i<20;i++)search.push(...await Promise.all(Array.from({length:5},
  ()=>time('/listen/discover?q=Violet',{},200))));
const playback=[];
for(let i=0;i<30;i++)playback.push(await time('/listen/audio?id='+track.version,
  {headers:{Cookie:cookie,Range:'bytes=0-9999'}},206));
console.log(JSON.stringify({releases:state.releases.length,searchRequests:search.length,searchConcurrency:5,
  searchP95Ms:p95(search),rangeRequests:playback.length,rangeP95Ms:p95(playback)},null,2));
