import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { setup } from '../support/listener.js';
import { openStorage } from '../src/admin/storage.js';
import { changeRelease } from '../src/catalog/rights.js';
import { editions, fixtureKey } from '../src/listen/fixtures.js';
import { horizon, validateRoom, resolveRoom, moveCamera, checkArtwork } from '../src/listen/room-config.js';
import { scene } from '../src/listen/room-scene.js';
import { rasterize } from '../src/listen/sleeve.js';

test('local room registry and JPEG pin reject unknown versions, altered provenance and invalid layouts',async()=>{
  assert.equal(validateRoom(horizon).featured,fixtureKey(0));
  assert.equal(horizon.artistRef,fixtureKey(0)+':artist');
  assert.equal(horizon.asset.environment,horizon.id);
  const bytes=readFileSync(new URL('../src/listen/art/9.jpg',import.meta.url));
  await checkArtwork(bytes);
  bytes[10]^=1;
  await assert.rejects(checkArtwork(bytes),/integrity/);
  for (const patch of [{id:'x'},{version:2},{artistRef:'artist'},{featured:fixtureKey(1)},
    {theme:'invalid'},{light:Infinity},{camera:{x:0,z:4}},{layout:{height:1,width:1}},
    {accessibility:{reduceMotion:'no',startFlat:true}},{asset:null},{privateNote:'hidden'},
    ...['review','version','creator','attribution','source','usage','sha256','environment'].map(k=>({
      asset:{...horizon.asset,[k]:'other'},
    }))]) assert.throws(()=>validateRoom({...horizon,...patch}),/Unrecognized/);
});

test('navigation keys bound the camera and reset to the configured view',()=>{
  let pos=horizon.camera;
  for(const key of ['ArrowLeft','ArrowUp']) for(let i=0;i<12;i++) pos=moveCamera(pos,key);
  assert.deepEqual(pos,{x:-3,z:7});
  for(const key of ['ArrowRight','ArrowDown']) for(let i=0;i<12;i++) pos=moveCamera(pos,key);
  assert.deepEqual(pos,{x:3,z:11});
  assert.deepEqual(moveCamera(pos,'Home'),horizon.camera);
});

for (const [w,h] of [[960,300],[340,354]]) test('software scene covers '+w+'×'+h+' and projects a selectable, lit album',()=>{
  const texture=new Uint8ClampedArray(1024**2*4);
  // Isolate the cover tile from all other materials.
  for(let y=384;y<768;y++) texture.fill(200,4*y*1024,4*(y*1024+384));
  const pixels=new Uint8ClampedArray(w*h*4);
  const render=(camera,light=1)=>{
    const {vertices,surface}=scene({...horizon,light},camera,w/h);
    rasterize(vertices,pixels,w,texture,1024,h);
    assert(pixels.every((v,i)=>i%4!==3||v===255));
    const index=Math.floor(surface.top*h/100)*w+Math.floor(surface.left*w/100);
    assert.equal(pixels[index*4],Math.round(200*light*1.06));
    return surface;
  };
  const initial=render(horizon.camera);
  const near=render({x:-3,z:7},.5);
  assert(near.left>initial.left && near.width>initial.width);
  assert(near.left+near.width/2<100);
});

test('room resolves current catalog party and release; approved access stays separate from discovery and Studio',async t=>{
  const {client,request,catalog}=await setup(t);
  const guest=client();
  const {releases}=await guest.state();
  const room=resolveRoom(releases);
  assert.equal(room.release.artist,editions[0][1]);
  assert.equal(room.release.id,releases[0].id);
  const record=catalog.read(data=>new Map(data.releases).get(room.release.id));
  assert.equal(record.provenance.reference+':'+record.artistIds[0],room.config.artistRef);
  assert.equal(resolveRoom([]),null);
  assert.equal(resolveRoom([...releases,releases[0]]),null);
  assert.equal(resolveRoom([{...releases[0],artist:'impersonator'}]),null);
  const changed=structuredClone(releases);
  changed[0].tracks[0].version=randomUUID();
  assert.notEqual(resolveRoom(changed).key,room.key);
  assert.equal((await guest.audio(room.release.tracks[0].version)).status,401);
  for(const path of ['/listen/studio-room.js','/scripts/studio-room.js','/listen/studio'])
    assert.equal((await request(path)).status,404);
  for(const name of ['room','room-scene','room-config'])
    assert.equal((await request('/listen/'+name+'.js')).status,200);
});

test('room preserves listener isolation and queue; current revocation removes surface and denies media',async t=>{
  const {client,dir,catalog}=await setup(t);
  const a=client(),b=client();
  for(const [user,name] of [[a,'first'],[b,'second']]) await user.action('create',{name,password:randomUUID()});
  const {release}=resolveRoom((await a.state()).releases);
  const [one,two]=release.tracks;
  const resume={current:one.id,version:one.version,position:4,queue:[two.id,one.id]};
  await a.action('context',{resume,preferences:{volume:.5,muted:false,repeat:false,shuffle:false}});
  const library=openStorage(join(dir,'library'));
  const tip=()=>library.read(data=>data.ledger.tip);
  const before=tip();
  assert(resolveRoom((await b.state()).releases));
  assert.equal((await b.state()).context.resume,null);
  assert.deepEqual((await a.state()).context.resume,resume);
  assert.equal(tip(),before);
  assert.equal((await a.audio(one.version,'bytes=0-3')).status,206);
  catalog(data=>{
    const r=new Map(data.releases).get(release.id);
    const form=new URLSearchParams({revision:r.revision,decision:'REVOKED',rationale:'Room test'});
    assert.equal(changeRelease(r,'decide',form,'fixture-reviewer',new Date().toISOString().slice(0,10)),undefined);
    data.audit.push({type:'decide',actor:'fixture-reviewer',at:new Date().toISOString(),releaseId:r.id,state:r.rightsStatus});
  });
  for(const user of [a,b]) {
    const state=await user.state();
    assert.equal(resolveRoom(state.releases),null);
    assert.equal(state.context.resume,null);
    assert.equal((await user.audio(one.version)).status,403);
  }
});
