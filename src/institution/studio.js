import { check, integer, get, operation as op, project, text, distinct } from '../enterprise/authority.js';
import { hash } from '../recovery/ledger.js';
import { currentAsset } from '../media/intake.js';
import { checksum, inspectWave } from '../media/wave.js';
import { mixPcm } from '../media/mix.js';
import { activeQualification } from '../workforce/assessment.js';
import { score, synth, edit, normalize, projectFrame, picture } from './render.js';

function file(bytes,type='audio/wav') {
  return {type,sha256:checksum(bytes),size:bytes.length,data:bytes.toString('base64')};
}
export function bytes(asset) {
  const b=Buffer.from(asset.data,'base64');
  check(checksum(b)===asset.sha256,'OUTPUT_CHANGED');
  return b;
}

function qualified(t,job,p,at,principal) {
  const q=get(t.qualifications,job.qualification);
  check(job.project===p.id && job.brief===p.revision && job.state==='accepted' &&
    q.project===p.id && q.code==='R6' && q.worker===job.worker && principal(job.worker)?.active &&
    activeQualification(q,at),'QUALIFICATION_HELD');
}

export function intact(t,p,at,principal) {
  const d=p.desks;
  check(p.productionRevision===p.revision,'BRIEF_CHANGED');
  qualified(t,get(t.jobs,d.S14.job),p,at,principal);
  const stem=get(t.media,d.S05.asset);
  const performer=get(t.parties,stem.credit);
  check(performer.kind!=='contributor'||performer.creditState==='confirmed','CREDIT_HELD');
  check(currentAsset(stem,t.media) && stem.sha256===d.S05.digest,'TAKE_SUPERSEDED');
  for(const item of Object.values(d)) if(item.file) bytes(item.file);
}

const steps={
  S14:['Production schedule','producer',({t,p,at,principal},i)=>{
    check(p.authorization?.deadline>at && principal(p.authorization.by)?.active,'PROJECT_AUTHORIZATION_REQUIRED');
    const terms=get(t.agreements,i.agreement);
    check(terms.project===p.id && terms.state==='approved','ORDER_REQUIRED');
    qualified(t,get(t.jobs,i.job),p,at,principal);
    const start=integer(i.start,at,at+86400000), end=integer(i.end,start+1,start+86400000);
    check(!t.projects.some(x=>x.desks?.S14?.start<end && start<x.desks.S14.end),'DOUBLE_BOOKED');
    return {start,end,agreement:terms.id,job:i.job,cents:integer(i.cents,0,0)};
  }],
  S01:['Artist development','artist',({p},i)=>({
    goal:p.goal,milestone:text(i.milestone),target:integer(i.target,1,100),due:p.desks.S14.end
  })],
  S02:['Songwriting','artist',({p},i)=>{
    check(Array.isArray(i.notes) && [4,8,16].includes(i.notes.length),'SCORE_LENGTH');
    check(integer(i.writer,1,10000)+integer(i.publisher,0,9999)===10000,'SPLIT_HELD');
    return {lyrics:text(i.lyrics,500),notes:i.notes.map(n=>integer(n,36,84)),
      file:file(score(i.notes),'audio/midi'),work:hash([p.id,i.lyrics,i.notes]),shares:[[p.artist,i.writer],[p.label,i.publisher]]};
  }],
  S03:['Music direction','producer',({p},i)=>({
    reference:text(i.reference),cue:text(i.cue),transpose:integer(i.transpose,-12,12),
    beatMs:2000/p.desks.S02.notes.length
  })],
  S04:['Arrangement','producer',({p},i)=>{
    const {S02,S03}=p.desks;
    const notes=S02.notes.map(n=>n+S03.transpose);
    const split=integer(i.rotate,0,notes.length-1);
    const arranged=notes.slice(split).concat(notes.slice(0,split));
    return {notes:arranged,session:p.revision,file:file(score(arranged),'audio/midi')};
  }],
  S05:['Recording coordination','producer',({t,p},i)=>{
    const a=get(t.media??[],i.asset);
    check(a.project===p.id && a.role==='stem' && currentAsset(a,t.media),'REVIEWED_STEM_REQUIRED');
    const performer=get(t.parties,a.credit);
    check(performer.kind!=='contributor'||performer.creditState==='confirmed','CREDIT_HELD');
    return {asset:a.id,digest:a.sha256,consent:text(i.consent),slate:text(i.slate),performer:a.credit};
  }],
  S06:['Edit / engineering','producer',({t,p},i)=>{
    const raw=get(t.media,p.desks.S05.asset);
    check(currentAsset(raw,t.media),'TAKE_SUPERSEDED');
    const offset=integer(i.offset,0,224000), fade=integer(i.fade,1,4000);
    return {offset,fade,file:file(edit(bytes(raw),offset,fade))};
  }],
  S09:['Sound design','producer',({p},i)=>{
    const harmonic=integer(i.harmonic,0,100);
    return {harmonic,file:file(synth(p.desks.S04.notes,harmonic))};
  }],
  S07:['Mixing','producer',({p},i)=>{
    const {S06,S09}=p.desks;
    const gain=integer(i.gain,1,100);
    const track=bytes(S06.file);
    for(let n=44;n<track.length;n+=2)track.writeInt16LE(Math.round(track.readInt16LE(n)*gain/100),n);
    return {gain,file:file(mixPcm([track,bytes(S09.file)]))};
  }],
  S08:['Mastering','producer',({p},i)=>{
    const peak=integer(i.peak,1000,30000);
    const master=normalize(bytes(p.desks.S07.file),peak);
    return {profile:inspectWave(master),file:file(master)};
  }],
  S12:['Virtual production','producer',({t,p},i)=>{
    const stage=get(t.stages,i.stage);
    check(stage.project===p.id && stage.brief===p.revision && stage.cuts.at(-1).to===2,'SHOT_SYNC');
    return {stage:stage.id,frames:Array.from({length:16},(_,f)=>projectFrame(stage,f))};
  }],
  S11:['Cinema conform','producer',({p},i)=>{
    const frames=p.desks.S12.frames;
    const captions=frames.flatMap((frame,n)=>frame.caption===frames[n-1]?.caption?[]:
      [{atMs:n*125,caption:frame.caption}]);
    return {fps:8,captions,grade:integer(i.grade,0,255),clearance:text(i.clearance)};
  }],
  S10:['Music video','producer',({p},i)=>{
    const {S12,S11,S08}=p.desks;
    return {treatment:text(i.treatment),file:file(picture(S12.frames,bytes(S08.file),S11.grade),'video/webm')};
  }],
  S13:['Immersive album','producer',({p},i)=>({
    focus:integer(i.focus,0,15),stage:p.desks.S12.stage,flat:p.desks.S10.file.sha256,
    soundtrack:p.desks.S08.file.sha256,mode:'software'
  })],
  S15:['Delivery QC','reviewer',({t,p,at,principal,actor},i)=>{
    intact(t,p,at,principal);
    for(const item of Object.values(p.desks)) distinct(actor,item.by);
    const m=inspectWave(bytes(p.desks.S08.file));
    check(m.durationMs===2000 && m.peak<=30000 && p.desks.S12.frames.length===16,'QC_HELD');
    check(i.pin===hash(p.desks),'PIN_CHANGED',409);
    return {pin:i.pin,report:text(i.report),passed:true};
  }]
};
export const desks=Object.entries(steps).map(([id,[name,role]])=>({id,name,role}));

export function progress(p) {
  const done=Object.keys(p.desks??{});
  const outputs=Object.entries(p.desks??{}).map(([id,{file,...item}])=>({
    id,...item,...(file?{sha256:file.sha256,type:file.type,size:file.size}:{})
  }));
  return {project:p.id,title:p.title,revision:p.revision,outputs,next:desks[done.length]?.id??null,
    pin:hash(p.desks??{}),accepted:p.client?.pin};
}

export const studio={
  produce:op(['producer','artist','reviewer'],ctx=>{
    const {t,actor,input,at,id}=ctx;
    const p=project(t,input.project,actor,at);
    const next=desks[Object.keys(p.desks??{}).length];
    check(next && next.id===input.desk && next.role===actor.role,'DESK_SEQUENCE');
    if(!p.desks){p.desks={};p.productionRevision=p.revision;}
    check(p.productionRevision===p.revision,'BRIEF_CHANGED');
    if(next.id!=='S14')check(p.desks.S14.end>at,'SCHEDULE_EXPIRED');
    const output=steps[next.id][2]({...ctx,p},input);
    p.desks[next.id]={...output,by:actor.id,receipt:id,at};
    return {desk:next.id,pin:hash(p.desks),digest:output.file?.sha256??null};
  }),
  returnWork:op(['reviewer','label'],({t,input,actor,at})=>{
    const p=project(t,input.project,actor,at);
    check(!p.client && p.desks && Object.hasOwn(p.desks,input.desk),'REVISION_CLOSED');
    const reason=text(input.reason);
    const pin=hash(p.desks);
    (p.history??=[]).push({pin,reason,by:actor.id,at,outputs:p.desks});
    p.desks=Object.fromEntries(Object.entries(p.desks).slice(0,desks.findIndex(d=>d.id===input.desk)));
    return {pin,reason};
  }),
  acceptOrder:op('label',({t,input,actor,at,principal})=>{
    const p=project(t,input.project,actor,at);
    check(!p.client && p.desks?.S15 && input.pin===hash(p.desks),'ACCEPTANCE_HELD');
    intact(t,p,at,principal);
    return p.client={by:actor.id,pin:input.pin,at};
  })
};
