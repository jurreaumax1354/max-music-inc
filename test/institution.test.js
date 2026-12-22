import {service} from '../src/institution/service.js';
import {deflateSync,crc32} from 'node:zlib';
function chunk(kind,data) {
  const result=Buffer.alloc(12+data.length);
  result.writeUInt32BE(data.length);
  result.write(kind,4);
  data.copy(result,8);
  result.writeUInt32BE(crc32(result.subarray(4,-4)),result.length-4);
  return result;
}
function cover(pixels=[0,14,200,100]) {
  const header=Buffer.from('00000001000000010802000000','hex');
  return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',header),
    chunk('IDAT',deflateSync(Buffer.from(pixels))),chunk('IEND',Buffer.alloc(0))]);
}
import { createServer } from 'node:http';
import { prepareListener } from '../src/listen/bootstrap.js';
import { createListener } from '../src/listen/http.js';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { initialize, restrictedCopy } from '../src/institution/local.js';
import { plan, adapter } from '../src/institution/manifest.js';
import { audience } from '../src/institution/audience.js';
import { wave } from '../src/institution/render.js';
import { checksum } from '../src/media/wave.js';
import { parseSnapshot } from '../src/admin/storage.js';

const models=[
  {institution:'label-a',model:'max-owned',owner:'max',operator:'max'},
  {institution:'label-b',model:'client-owned',owner:'client',operator:'client'},
  {institution:'label-c',model:'max-managed',owner:'client',operator:'max',delegation:'sandbox-only'}
];
for(const model of models)test('Integrated free project through recall: '+model.model,{timeout:60000},async t=>{
  const root=mkdtempSync(join(tmpdir(),'institution-'));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const dir=join(root,'private');
  let now=1800000000000;
  const clock=()=>now;
  const {service:s,store}=initialize(dir,model,clock);
  const call=(actor,op,input={},key=randomUUID())=>s.execute(actor,{op,input,key,revision:s.state(actor).revision}).data;
  const sponsor=(op,input)=>call('sponsor',op,input);
  const reviewer=(op,input)=>call('reviewer',op,input);
  const producer=(op,input)=>call('producer',op,input);
  const listener=(op,input)=>call('listener',op,input);
  const manifest=plan(model);
  assert.equal(manifest.ports.length,7);
  for(const port of manifest.ports)assert.throws(()=>adapter(port.port,manifest).invoke(),/DISABLED/);
  assert.throws(()=>initialize(dir,{...model,institution:'foreign'}),/INSTANCE_MISMATCH/);
  assert.throws(()=>listener('party',{}),/ACTION_DENIED/);
  if(model.model==='max-managed'){
    assert.throws(()=>s.state('producer'),/OPERATOR_INACTIVE/);
    sponsor('delegate',{duration:3600000});
  } else assert.throws(()=>sponsor('delegate',{duration:1}),/NOT_MANAGED/);
  const parties={};
  for(const kind of ['artist','label']){
    const party=sponsor('party',{kind,name:kind});
    parties[kind]=party.id;
    const invite=sponsor('invite',{party:party.id,invitee:kind});
    if(kind==='artist'){
      const application=call('artist','applyArtist',{name:kind,evidence:'Synthetic identity'}).id;
      assert.throws(()=>call('artist','enroll',{invite:invite.id}),/APPLICATION_HELD/);
      reviewer('decideArtist',{application,accept:true,reason:'Verified local record'});
    }
    call(kind,'enroll',{invite:invite.id});
  }
  call('artist','artistProfile',{bio:'Original artist'});
  const members=['artist','label','producer','reviewer','icv','editor','sponsor'];
  const {id:mandate}=sponsor('mandate',{members,duration:7200000,title:'Proxy'});
  reviewer('approveMandate',{mandate});
  const {id:project}=call('artist','brief',{mandate,label:parties.label,title:'Daybreak',goal:'Render'});
  const {id:opportunity}=sponsor('prospect',{label:parties.label,title:'EP'});
  sponsor('advance',{opportunity});
  const {id:quote}=sponsor('quote',{title:'Remote',cents:0});
  call('finance','approveQuote',{quote});
  call('label','authorizeProject',{project,duration:50000});
  const {id:agreement}=sponsor('agreement',{project,pool:101,artistBps:6300});
  reviewer('approveAgreement',{agreement});
  const e=call('icv','submitAssessment',{project,code:'R6',sample:'Synthetic validation'});
  const rubric={assessment:e.id,digest:e.evidence.digest,decision:'active',duration:3600000,reason:'Verified',critical:true};
  const cards=reviewer('competencies');
  assert.equal(cards.length,39);
  assert.deepEqual(cards.filter(c=>c.disposition==='assessment-required').map(c=>c.code),['R6']);
  assert.throws(()=>reviewer('assess',{...rubric,score:89}),/RUBRIC_HELD/);
  const q=reviewer('assess',{...rubric,score:92});
  assert.equal(q.review.adverseRejected,true);
  const {id:job}=producer('assign',{project,qualification:q.qualification});
  assert.throws(()=>call('icv','tool',{job,tool:'unregistered'}),/LEASE_DENIED/);
  call('icv','tool',{job,tool:'metadata-v1'});
  reviewer('acceptTask',{job});
  const raw=wave(i=>Math.sin(i/8)*6000);
  let asset;
  if(model.model==='max-owned'){
    for(let offset=0;offset<raw.length;offset+=4096){
      asset=call('artist','uploadPart',{project,description:'Synthetic capture',format:'audio/wav',
        offset,size:raw.length,data:raw.subarray(offset,offset+4096).toString('base64'),sha256:checksum(raw)});
    }
    assert.equal(asset.sha256,checksum(raw));
  }else asset=producer('intakeAsset',{project,data:raw.toString('base64'),sha256:checksum(raw),format:'audio/wav',
    credit:parties.artist,description:'Local take',role:'stem',provenance:{source:'synthetic',reference:'take'}});
  reviewer('reviewAsset',{asset:asset.id,accept:true,sha256:asset.sha256,evidence:'PCM inspected'});
  const {id:stage}=producer('stage',{project,cameras:[{name:'A',x:1,z:8},{name:'B',x:-1,z:9}],
    cuts:[{camera:'A',seconds:1,caption:'Enter'},{camera:'B',seconds:1,caption:'Outro'}]});
  let pin;
  function step(desk,fields,actor='producer'){
    pin=call(actor,'produce',{project,desk,...fields}).pin;
  }
  assert.throws(()=>step('S08',{}),/DESK_SEQUENCE/);
  step('S14',{job,agreement,start:now,end:now+50000,cents:0});
  step('S01',{milestone:'Write',target:1},'artist');
  assert.throws(()=>step('S02',{lyrics:'Rise',notes:[48,50,55,57],writer:9999,publisher:0},'artist'),/SPLIT_HELD/);
  step('S02',{lyrics:'Rise',notes:[48,50,55,57],writer:7000,publisher:3000},'artist');
  step('S03',{reference:'Test',cue:'Dawn',transpose:1});
  step('S04',{rotate:1});
  const midi=reviewer('reviewOutput',{project,desk:'S04'});
  const track=Buffer.from(midi.data,'base64');
  assert.equal(track.toString('ascii',0,4),'MThd');
  assert.equal(track.length,22+track.readUInt32BE(18));
  assert.equal(track[31],51);
  step('S05',{asset:asset.id,consent:'Synthetic',slate:'A'});
  step('S06',{offset:0,fade:100});
  step('S09',{harmonic:30});
  step('S07',{gain:80});
  step('S08',{peak:16000});
  reviewer('returnWork',{project,desk:'S08',reason:'Revise level'});
  step('S08',{peak:17000});
  step('S12',{stage});
  step('S11',{grade:125,clearance:'Original'});
  step('S10',{treatment:'Pulse'});
  step('S13',{focus:7});
  assert.throws(()=>step('S15',{pin:'old',report:'stale'},'reviewer'),/PIN_CHANGED/);
  step('S15',{pin,report:'Verified'},'reviewer');
  assert.equal(s.state('artist').production[0].outputs.length,15);
  // The returned S08 is retained, but unchanged predecessor receipts are shared.
  const sizes=s.state('producer').production[0].outputs.map(o=>o.size??0);
  const expectedBytes=raw.length+32044+sizes.reduce((sum,n)=>sum+n,0);
  assert.equal(s.state('reviewer').metrics.recordedBytes,expectedBytes);
  call('label','acceptOrder',{project,pin});
  assert.throws(()=>call('finance','invoice'),/ACTION_DENIED/);
  const submit=(op,input)=>call('artist',op,input);
  const png=cover();
  const part={project,format:'image/png',sha256:checksum(png),size:png.length,description:'Synthetic cover',
    data:png.subarray(0,20).toString('base64'),offset:0};
  const interrupted=service(fn=>store(data=>{fn(data);throw Error('interrupted');}),clock);
  const interrupt=(actor,op,input)=>{
    const revision=s.state(actor).revision;
    assert.throws(()=>interrupted.execute(actor,{op,input,revision,key:randomUUID()}),/interrupted/);
    assert.equal(s.state(actor).revision,revision);
  };
  interrupt('artist','uploadPart',part);
  submit('uploadPart',part);
  assert.throws(()=>submit('uploadPart',part),/OFFSET_CONFLICT/);
  const reopenedUpload=initialize(dir,model,clock).service.state('artist').records.uploads[0];
  assert.equal(reopenedUpload.bytes,20);
  const last={...part,offset:20,data:png.subarray(20).toString('base64')};
  assert.throws(()=>submit('uploadPart',{...last,data:Buffer.alloc(png.length-20).toString('base64')}),/PNG/);
  interrupt('artist','uploadPart',last);
  const image=submit('uploadPart',last);
  assert.equal(s.state('artist').records.uploads.length,0);
  assert.throws(()=>submit('uploadPart',{...part,data:png.toString('base64')}),/DUPLICATE_ASSET/);
  const collection=submit('saveAlbum',{project,title:'Draft'}).id;
  submit('saveAlbum',{project,title:'Sunrise',collection});
  const draft={project,pin,genre:'Jazz',collection,position:1,cover:image.id,art:2};
  assert.throws(()=>submit('listEdition',draft),/COVER_HELD/);
  reviewer('reviewAsset',{asset:image.id,sha256:image.sha256,accept:true,evidence:'Approved synthetic art'});
  const rejected=call('editor','listEdition',{project,pin,genre:'Jazz'});
  reviewer('rejectEdition',{release:rejected.id,pin,reason:'Missing collection'});
  interrupt('artist','listEdition',draft);
  const {id:release}=submit('listEdition',draft);
  assert.throws(()=>submit('saveAlbum',{project,title:'Change',collection}),/ALBUM_PINNED/);
  const grant={release,pin,start:now+1,end:now+30000,territory:'US',composition:'C',recording:'R',visual:'V',sync:'S'};
  assert.throws(()=>reviewer('license',{...grant,pin:'wrong'}),/RIGHTS_HELD/);
  interrupt('reviewer','license',grant);
  assert.throws(()=>reviewer('license',{release,pin,premium:true}),/PAYMENT_DISABLED/);
  reviewer('license',{release,pin,start:now+1,end:now+30000,territory:'US',premium:false,
    composition:'C',recording:'R',visual:'V',sync:'S'});
  assert.throws(()=>listener('trial',{action:'start'}),/PAYMENT_DISABLED/);
  assert.deepEqual(listener('search',{}),[]);
  now++;
  assert.equal(listener('search',{term:'jazz'}).length,1);
  sponsor('holdRelease',{release,reason:'Check credits'});
  assert.deepEqual(listener('search',{}),[]);
  call('artist','appealHold',{release,evidence:'Confirmed credits'});
  assert.throws(()=>call('artist','decideAppeal',{release}),/ACTION_DENIED/);
  reviewer('decideAppeal',{release,upheld:false,reason:'Reviewed'});
  const delivery=call('editor','distribute',{release});
  const publicView=audience(store,clock);
  const web=join(root,'web');
  prepareListener(web);
  let handle=createListener(web,undefined,true,publicView);
  const srv=createServer((req,res)=>handle(req,res,req.url.split('?')[0]).catch(()=>res.writeHead(503).end()));
  await new Promise(done=>srv.listen(0,'127.0.0.1',done));
  t.after(()=>srv.close());
  const base='http://127.0.0.1:'+srv.address().port+'/listen/';
  const post=(body,headers={})=>fetch(base+'action',{method:'POST',
    headers:{'content-type':'application/json',...headers},body:JSON.stringify(body)});
  const credentials={name:'reader',password:randomUUID()};
  const registration=await post({action:'create',...credentials});
  assert.equal(registration.status,200);
  let cookie=registration.headers.get('set-cookie').split(';')[0];
  const state=()=>fetch(base+'state',{headers:{cookie}}).then(r=>r.json());
  const {releases,csrf,revision}=await state();
  assert.ok(releases.some(r=>r.id===release && r.album==='Sunrise' && r.bio==='Original artist'));
  const save=await post({action:'track',track:project,revision},{cookie,'x-listener-csrf':csrf});
  assert.equal(save.status,200);
  assert.ok((await state()).listener.tracks.includes(project));
  for(let n=0;n<2;n++){
    const reopened=initialize(dir,model,clock);
    handle=createListener(web,undefined,true,audience(reopened.store,clock));
    assert.equal((await state()).listener,null);
    const login=await post({action:'login',...credentials});
    assert.equal(login.status,200);
    cookie=login.headers.get('set-cookie').split(';')[0];
    assert.ok((await state()).listener.tracks.includes(project));
  }
  const artwork=()=>fetch(base+'cover?id='+release);
  assert.deepEqual(Buffer.from(await (await artwork()).arrayBuffer()),png);
  const stream=()=>fetch(base+'audio?id='+release,{headers:{cookie,range:'bytes=0-3'}});
  const rangeResponse=await stream();
  assert.equal(rangeResponse.status,206);
  assert.equal(await rangeResponse.text(),'RIFF');
  assert.ok((await state()).chart.includes(project));
  assert.equal((await post({action:'trial',revision},{cookie,'x-listener-csrf':csrf})).status,403);
  assert.equal(publicView('US')[0].id,release);
  assert.equal(publicView('GB',release),undefined);
  assert.equal(publicView('US',release,'bytes=0-3').audio.toString(),'RIFF');
  call('industry','failDelivery',{release,digest:delivery.digest,reason:'offline'});
  const retry=call('editor','retryDelivery',{release});
  assert.throws(()=>call('industry','receive',{release,digest:delivery.digest}),/RECEIPT_HELD/);
  call('industry','receive',{release,digest:retry.digest});
  assert.throws(()=>call('industry','receive',{release,digest:retry.digest}),/RECEIPT_HELD/);
  listener('library',{queue:[release],position:100,preference:'Jazz'});
  const key=randomUUID();
  const input={release,consent:true};
  const audio=call('listener','play',input,key);
  assert.equal(Buffer.from(audio.asset.data,'base64').length,32044);
  const video=listener('play',{...input,video:true});
  assert.equal(video.frames.length,16);
  assert.equal(Buffer.from(video.asset.data,'base64').readUInt32BE(0),0x1a45dfa3);
  const decoded=spawnSync('ffmpeg',['-loglevel','error','-xerror','-i','pipe:0','-f','null','-'],
    {input:Buffer.from(video.asset.data,'base64'),timeout:8000});
  assert.equal(decoded.status,0);
  assert.equal(decoded.stderr.toString(),'');
  const currentState=await state();
  const headers={cookie,'x-listener-csrf':currentState.csrf};
  for(const action of ['trial','premium','subscribe','checkout','payment','charge','purchase','payout','settle']){
    assert.equal((await post({action,revision:currentState.revision},headers)).status,403);
  }
  assert.equal((await state()).revision,currentState.revision);
  const claim=call('artist','dispute',{release,evidence:'Review'});
  assert.throws(()=>listener('play',input),/PLAYBACK_HELD/);
  assert.equal((await stream()).status,403);
  assert.equal((await artwork()).status,404);
  assert.equal((await state()).releases.some(r=>r.id===release),false);
  reviewer('resolveCase',{claim:claim.id,upheld:false,reason:'Verified'});
  interrupt('finance','reconcile',{release});
  const statement=call('finance','reconcile',{release});
  assert.equal(statement.units,101);
  reviewer('close',{statement:statement.id});
  assert.equal(s.state('finance').records.journal[0].entries.reduce((n,x)=>n+x.units,0),0);
  assert.equal(publicView('US',release,'bytes=999999-').status,416);
  reviewer('withdrawEdition',{release});
  assert.equal(publicView('US',release),undefined);
  assert.equal((await stream()).status,403);
  assert.equal((await artwork()).status,404);
  assert.ok(!(await state()).releases.some(r=>r.id===release));
  assert.throws(()=>listener('play',input),/PLAYBACK_HELD/);
  assert.equal(call('listener','play',input,key),undefined);
  assert.deepEqual(s.state('listener').queue,[]);
  const [first,second]=s.state('support').records.events;
  assert.throws(()=>call('support','processEvents',{event:second.id}),/SEQUENCE_GAP/);
  interrupt('support','processEvents',{event:first.id});
  call('support','processEvents',{event:first.id});
  assert.ok(call('support','processEvents',{event:first.id}).duplicate);
  const pending=producer('assign',{project,qualification:q.qualification});
  reviewer('reviewQualification',{qualification:q.qualification,status:'revoked',reason:'Review expired'});
  assert.equal(s.state('producer').records.jobs.find(j=>j.id===pending.id).state,'held');
  assert.throws(()=>producer('assign',{project,qualification:q.qualification}),/UNQUALIFIED/);
  assert.throws(()=>call('icv','tool',{job:pending.id,tool:'metadata-v1'}),/LEASE_DENIED/);
  sponsor('suspend',{actor:'artist'});
  assert.throws(()=>s.state('artist'),/SESSION_REVOKED/);
  const stageCopy=call('recovery','checkpoint');
  reviewer('approveCheckpoint',{checkpoint:stageCopy.id,tip:stageCopy.tip});
  const path=join(root,'copy');
  restrictedCopy(store,stageCopy.id,path);
  assert.equal(parseSnapshot(readFileSync(path,'utf8')).recoveryHold,true);
  assert.equal(initialize(dir,model,clock).service.state('reviewer').metrics.uses,1);
  sponsor('transfer',{successor:'New custodian'});
  assert.throws(()=>s.state('producer'),/OPERATOR_INACTIVE/);
  assert.throws(()=>listener('trial',{action:'cancel'}),/TRANSFER_FROZEN/);
});
