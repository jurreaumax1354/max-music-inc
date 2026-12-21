import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { crc32, deflateSync } from 'node:zlib';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { client, operatorClients, workflow } from '../support/enterprise-rehearsal.js';
import { hash } from '../src/recovery/ledger.js';
import { openStorage } from '../src/admin/storage.js';
import { stageCoordinated, verifyCoordinated } from '../src/governance/coordinated-recovery.js';
import { inspectMedia } from '../src/media/intake.js';
import { activeQualification } from '../src/workforce/assessment.js';
import { enterprise } from '../src/enterprise/service.js';

const sum=bytes=>createHash('sha256').update(bytes).digest('hex');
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
test('closed PNG/PCM profile rejects bad checksums, dimensions, decompression bounds and unsupported formats',()=>{
  const good=cover();
  assert.deepEqual(inspectMedia('image/png',good),{width:1,height:1,channels:3});
  for(const input of [good.subarray(0,-1),cover([5,0,0,0]),cover(Array(100).fill(0))])assert.throws(()=>inspectMedia('image/png',input));
  const corrupt=Buffer.from(good);corrupt[25]^=1;
  assert.throws(()=>inspectMedia('image/png',corrupt),/PNG_CRC/);
  assert.throws(()=>inspectMedia('image/svg+xml',good),/MEDIA_TYPE/);
  assert.throws(()=>inspectMedia('audio/wav',good),/WAV_FORMAT/);
});

test('one immutable policy projection per request and the next read observes withdrawal',()=>{
  let reads=0;
  const tenant={rights:[{release:'r',territory:'US',end:200,assets:[{id:'v',sha256:'x'}],mandate:'m'}],
    mandates:[{id:'m',start:0,end:200}],claims:[]};
  const svc=enterprise({read(f){reads++;return f({enterprise:{tenants:[structuredClone(tenant)]}});}}, {release:{id:'r'}},()=>100);
  const allow=svc.evaluator();
  for(let i=0;i<3;i++)assert(allow('r',{id:'v',sha256:'x'},'US'));
  assert.equal(reads,1);
  tenant.rights[0].revoked=true;
  assert(!svc.evaluator()('r',{id:'v',sha256:'x'},'US'));
  assert.equal(reads,2);
  assert(!activeQualification({start:1,end:10,status:'active'},10));
  assert(!activeQualification({start:1,end:10,status:'held'},9));
});

test('WP015 integrated media versions, workforce remediation, private moderation, reporting and coordinated recovery',{timeout:42000},async t=>{
  const scratch=mkdtempSync(join(tmpdir(),'wp015-test-')),root=join(scratch,'fixture');
  const child=spawn(process.execPath,['scripts/enterprise-local.js'],{env:{...process.env,NODE_ENV:'test',
    PORT:'0',MAX_MUSIC_ENTERPRISE_DIR:root},stdio:['ignore','pipe','inherit']});
  const exited=once(child,'exit');
  t.after(async()=>{child.kill();await exited;rmSync(scratch,{recursive:true,force:true});});
  const [output]=await Promise.race([once(child.stdout,'data'),exited.then(()=>{throw Error('startup');})]);
  const base='http://127.0.0.1:'+JSON.parse(output).port;
  const keys=JSON.parse(readFileSync(join(root,'authority.json')));
  const {call,operator}=operatorClients(base,keys);
  const run=await workflow(call)(), project=run.project.id;
  const catalog=openStorage(join(root,'catalog'));
  const original=catalog.read(s=>Buffer.from(s.originals[run.candidate.assets[0].id],'base64'));
  const intake=(bytes,format,role,options={})=>({project,format,role,
    data:bytes.toString('base64'),sha256:sum(bytes),credit:run.project.artist,
    provenance:{source:'synthetic',reference:'wp015-asset'},description:'Synthetic deliverable',...options});
  await assert.rejects(call('artist','intakeAsset',intake(cover(),'image/png','artwork')),/403/);
  await assert.rejects(call('producer','intakeAsset',intake(cover(),'image/png','artwork',{sha256:'bad'})),/MEDIA_DIGEST_MISMATCH/);
  await assert.rejects(call('producer','intakeAsset',intake(cover(),'image/png','artwork',{provenance:{}})),/PROVENANCE_REQUIRED/);
  await assert.rejects(call('producer','intakeAsset',intake(cover(),'image/png','artwork',{credit:'nonexistent'})),/404/);
  const image=await call('producer','intakeAsset',intake(cover(),'image/png','artwork'));
  assert.equal(image.status,'quarantined');
  assert.equal(image.data,undefined);
  await assert.rejects(call('producer','intakeAsset',intake(cover(),'image/png','artwork')),/DUPLICATE_ASSET/);
  const master=await call('producer','intakeAsset',intake(original,'audio/wav','master')); // larger than the ordinary JSON cap
  const stemBytes=Buffer.from(original);stemBytes[46]^=1;
  const contributor=await call('producer','contributorCredit',{project,name:'Synthetic Session Musician'});
  const stem=await call('producer','intakeAsset',intake(stemBytes,'audio/wav','stem',{credit:contributor.id}));
  await assert.rejects(call('producer','take',{project,assets:[master.id],arrangement:'a',edit:'e'}),/MEDIA_INTEGRITY/);
  const newImage=await call('producer','intakeAsset',intake(cover([0,220,20,40]),'image/png','artwork',{parent:image.id}));
  assert.equal(newImage.version,2);
  for(const asset of [image,newImage,master,stem])
    await call('reviewer','reviewAsset',{asset:asset.id,sha256:asset.sha256,accept:true,evidence:'Independent fixture review'});
  await assert.rejects(call('producer','take',{project,assets:[master.id,image.id],arrangement:'a',edit:'e'}),/MEDIA_INTEGRITY/);
  const otherStemBytes=Buffer.from(stemBytes);otherStemBytes[150]^=15;
  const otherStem=await call('producer','intakeAsset',intake(otherStemBytes,'audio/wav','stem'));
  await call('reviewer','reviewAsset',{asset:otherStem.id,sha256:otherStem.sha256,accept:true,evidence:'Second stem'});
  const mix=await call('producer','mixStems',{project,stems:[stem.id,otherStem.id],description:'Two-stem average'});
  assert.deepEqual(mix.sources.map(a=>a.id),[stem.id,otherStem.id]);
  assert.equal(mix.status,'quarantined');
  await call('reviewer','reviewAsset',{asset:mix.id,sha256:mix.sha256,accept:true,evidence:'Independent mix review'});
  const take=await call('producer','take',{project,assets:[mix.id,stem.id,newImage.id],arrangement:'Master and stem',edit:'Composed review'});
  assert(take.assets.every(a=>!a.data));
  const deliverable=await call('producer','deliverable',{take:take.id,stage:run.stage.id,job:run.task.id});
  await call('reviewer','accept',{deliverable:deliverable.id,pin:deliverable.pin});
  const input={deliverable:deliverable.id,pin:deliverable.pin,title:'WP015 synthetic single',track:'Take one'};
  await assert.rejects(call('editor','admit',input),/CREDITS_HELD/);
  await call('reviewer','confirmCredit',{credit:contributor.id,confirm:true,reference:'Synthetic session credit reviewed'});
  const reviewed=await call('editor','admit',input);
  assert.equal(reviewed.status,'restricted');
  assert(reviewed.release&&reviewed.localMedia);
  assert.equal(reviewed.title,input.title);
  await assert.rejects(call('reviewer','approvePreview',{candidate:reviewed.id,pin:reviewed.pin}),/RIGHTS_HELD/);
  const lineage=await call('reviewer','lineage',{candidate:reviewed.id});
  assert(lineage.graph.recordings[0].credits.includes(contributor.id));
  assert(lineage.graph.links.some(x=>x.type==='mixedFrom'&&x.to===otherStem.id));
  const sceneInput={project,cameras:run.stage.cameras,cuts:[{camera:'Wide room',seconds:2,caption:'Private'}]};
  await assert.rejects(call('producer','stage',{...sceneInput,visuals:[image.id]}),/SCENE_ASSET_HELD/);
  const second=await call('producer','stage',{...sceneInput,visuals:[newImage.id]});
  assert.equal(second.visuals[0].sha256,newImage.sha256);
  const roles=await call('icv','competencies',{});
  assert.equal(new Set(roles.map(r=>r.code)).size,39);
  assert.deepEqual(new Set(roles.map(r=>r.mode)),new Set(['human','software','ai-icv','supervised','human-plus-tool']));
  const human=await call('icv','submitAssessment',{project,code:'H0',sample:'human'}).catch(e=>e.message);
  assert.match(human,/UNKNOWN_COMPETENCY/);
  const nonTool=await call('icv','submitAssessment',{project,code:'B1',sample:'Role portfolio not a credential'});
  await assert.rejects(call('reviewer','assess',{assessment:nonTool.id,digest:nonTool.evidence.digest,
    decision:'active',reason:'claim only',duration:10000}),/EXECUTION_UNQUALIFIED/);
  async function assessment(){
    const e=await call('icv','submitAssessment',{project,code:'R6',sample:'Fixture metadata evidence'});
    return call('reviewer','assess',{assessment:e.id,digest:e.evidence.digest,decision:'active',
      reason:'Repeat deterministic assessment',duration:600000});
  }
  const q=await assessment();
  const job=await call('producer','assign',{project,qualification:q.qualification});
  await call('icv','escalateTask',{job:job.id,reason:'Require re-evaluation'});
  await assert.rejects(call('icv','tool',{job:job.id,tool:'metadata-v1'}),/LEASE_DENIED/);
  await call('reviewer','reviewEscalation',{job:job.id,reason:'Require a fresh assessment and assignment'});
  await call('reviewer','reviewQualification',{qualification:q.qualification,status:'revoked',reason:'Retest scope'});
  await assert.rejects(call('producer','assign',{project,qualification:q.qualification}),/UNQUALIFIED/);
  const latest=await assessment();
  const fresh=await call('producer','assign',{project,qualification:latest.qualification});
  assert((await call('icv','tool',{job:fresh.id,tool:'metadata-v1'})).valid);
  await call('reviewer','acceptTask',{job:fresh.id});

  await assert.rejects(call('observer','cue',{event:run.venue.id,purpose:'rehearsal'}),/AUDIENCE_DENIED/);
  const seat=await call('producer','admitAudience',{event:run.venue.id,person:'observer'});
  const audience=await call('observer','cue',{event:run.venue.id,purpose:'rehearsal'});
  assert.deepEqual(Object.keys(audience),['id','cuts','media']);
  assert.equal(audience.media,'held');
  await assert.rejects(call('observer','cue',{event:run.venue.id,purpose:'replay'}),/REPLAY_HELD/);
  await call('support','moderate',{event:run.venue.id,seat:seat.id});
  await assert.rejects(call('observer','cue',{event:run.venue.id,purpose:'rehearsal'}),/AUDIENCE_DENIED/);

  const listener=client(base);
  assert.equal((await listener('/listen/action',{action:'create',name:'closure-test',password:randomUUID()})).status,200);
  const {body:state,cookie}=await listener('/listen/state');
  const version=run.candidate.assets[0].id;
  const audio=()=>fetch(base+'/listen/audio?id='+version,{headers:{Cookie:cookie,Range:'bytes=0-11000'}});
  assert.equal((await listener('/listen/action',{action:'usage-consent',enabled:true},state.csrf)).status,200);
  const response=await audio();assert.equal(response.status,206);await response.arrayBuffer();
  const statement=await call('finance','statement',{agreement:run.agreement.id,candidate:run.candidate.id});
  await call('reviewer','closeStatement',{statement:statement.id});
  const ticket=await call('support','ticket',{permit:run.permit.id});
  await call('reviewer','resolveTicket',{ticket:ticket.id});
  assert.equal((await audio()).status,403);
  await listener('/listen/action',{action:'deactivate',revision:state.revision},state.csrf);
  assert.equal((await audio()).status,401);
  const metrics=await call('sponsor','reconcileOps',{});
  assert(metrics.reconciled);
  assert.equal(metrics.revokedPreviews,1);
  assert(metrics.periods.every(p=>p.balanced&&p.evidenceComplete));

  const operatorRecovery=await operator('recovery');
  const tip=async()=>(await operatorRecovery('/enterprise/state')).body.tip;
  const propose=async()=>call('recovery','proposeRestore',{witness:await tip(),coordinated:true});
  const stale=await propose();
  const guest=client(base);
  assert.equal((await guest('/listen/action',{action:'create',name:'frontier-drift',password:randomUUID()})).status,200);
  await assert.rejects(call('reviewer','authorizeStage',{plan:stale.id}),/FRONTIER_CHANGED/);
  const plan=await propose();
  await call('reviewer','authorizeStage',{plan:plan.id});
  const pin=await tip();
  const interrupted=join(scratch,'interrupted');
  const crash=spawnSync(process.execPath,['--input-type=module','-e',`
    import {stageCoordinated} from './src/governance/coordinated-recovery.js';
    stageCoordinated(process.argv[1],process.argv[2],process.argv[3],at=>{
      if(at==='wrote-catalog')process.kill(process.pid,'SIGKILL');
    });`,root,interrupted,pin]);
  assert.equal(crash.signal,'SIGKILL');
  assert(existsSync(join(interrupted,'catalog.json')));
  assert(!existsSync(join(interrupted,'restricted.json')));
  const stage=join(scratch,'stage');
  assert.throws(()=>stageCoordinated(root,stage,'earlier-receipt'),/STALE_COORDINATED_RECEIPT/);
  const receipt=stageCoordinated(root,stage,pin), verified=verifyCoordinated(stage,hash(receipt));
  assert.throws(()=>openStorage(stage),/RECOVERY_HOLD/);
  assert.equal(verified.snapshots.library.listeners.find(a=>a.name==='closure-test').status,'deactivated');
  assert(verified.snapshots.library.listeners.every(a=>!a.hash&&!a.salt));
  const recovered=verified.snapshots.enterprise.enterprise.tenants[0];
  assert.equal(recovered.usage[0].relationshipDigest,run.candidate.relationshipDigest);
  assert.equal(recovered.usage[0].permit,run.permit.id);
  assert(verified.snapshots.enterprise.enterprise.tenants[0].rights[0].revoked);
  assert(verified.snapshots.enterprise.enterprise.tenants[0].qualifications.some(q=>q.status==='revoked'));
  assert.throws(()=>stageCoordinated(root,stage,pin),/EEXIST/);
  const blob=join(stage,'library.json');
  writeFileSync(blob,readFileSync(blob,'utf8')+' ');
  assert.throws(()=>verifyCoordinated(stage,hash(receipt)),/SNAPSHOT_TAMPERED/);
});
