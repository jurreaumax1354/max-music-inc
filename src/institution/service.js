import {submissions} from './submissions.js';
import { mediaUsage, reconcileMedia } from './quota.js';
import { randomUUID } from 'node:crypto';
import { check, project, Refusal, integer, operation as op } from '../enterprise/authority.js';
import { actorFor } from '../governance/policy.js';
import { record, auditFor } from '../governance/audit.js';
import { hash } from '../recovery/ledger.js';
import { identity } from '../identity/registry.js';
import { workspaces } from '../enterprise/workspaces.js';
import { commercial } from '../enterprise/commercial.js';
import { operations as crm } from '../enterprise/operations.js';
import { projects } from '../studio/projects.js';
import { intake } from '../media/intake.js';
import { stages } from '../immersive/stage.js';
import { assessments } from '../workforce/assessment.js';
import { useTool } from '../workforce/tools.js';
import { taxonomy } from '../workforce/taxonomy.js';
import { tasks } from '../workforce/tasks.js';
import { operations } from './operations.js';
import { studio, progress, desks } from './studio.js';
import { catalogue, playback, release } from './release.js';

const commands={...identity,
  enroll:op(identity.enroll.role,ctx=>{
    const applications=ctx.t.applications?.filter(a=>a.by===ctx.actor.id);
    if(applications?.length){
      const invite=ctx.t.invites.find(i=>i.id===ctx.input.invite);
      const party=ctx.t.parties.find(p=>p.id===invite?.party);
      const latest=applications.at(-1);
      check(latest.state==='approved' && latest.name===party?.name,'APPLICATION_HELD');
    }
    return identity.enroll.run(ctx);
  }),...workspaces,...commercial,...crm,brief:projects.brief,...intake,...stages,
  ...assessments,...tasks,...operations,...submissions,...studio,...release,
  competencies:op(assessments.competencies.role,()=>taxonomy.map(card=>({...card,
    disposition:card.code==='R6'?'assessment-required':card.mode.startsWith('human')?'human-only':'disabled'}))),
  search:op('listener',({actor,t,input,at})=>catalogue(t,actor,at,typeof input.term==='string'?input.term.slice(0,120):'')),
  monitor:op('listener',({t,actor,input,at})=>{
    check(catalogue(t,actor,at).some(r=>r.id===input.release),'PLAYBACK_HELD');
    return true;
  }),
  reviewOutput:op(['artist','label','reviewer','producer'],({t,actor,input,at})=>{
    const p=project(t,input.project,actor,at);
    check(['S02','S04','S06','S07','S08','S09','S10'].includes(input.desk) && p.desks?.[input.desk],'OUTPUT_REQUIRED');
    return p.desks[input.desk].file;
  })
};
const reads=new Set(['competencies','stageView','search','monitor','reviewOutput']);
const delegated=new Set(['producer','icv','editor','support']);
const allowed=actor=>Object.keys(commands).filter(k=>[].concat(commands[k].role).includes(actor.role));

function authorize(s,who,at) {
  const {actor,t}=actorFor(s,who);
  if(delegated.has(actor.role)) check(!t.transfer &&
    (t.manifest.model!=='max-managed'||t.delegatedUntil>at),'OPERATOR_INACTIVE',401);
  return {actor,t};
}

function dashboard(s,who,at) {
  const {actor,t}=authorize(s,who,at);
  const base={workforceId:actor.role==='icv'?t.id+':icv':undefined,tenant:t.id,role:actor.role,actor:actor.id,allowed:allowed(actor),revision:t.revision,
    institution:t.manifest.model,records:{}};
  if(actor.role==='listener')return {...base,catalogue:catalogue(t,actor,at),
    queue:(actor.playlist??[]).filter(id=>catalogue(t,actor,at).some(r=>r.id===id)),position:actor.position,preference:actor.preference};
  if(actor.role==='industry')return {...base,records:{inbox:t.rights.filter(r=>r.delivery).map(
    ({id,title,delivery})=>({id,title,delivery}))}};
  const manager=['sponsor','reviewer','finance'].includes(actor.role);
  const scoped=t.projects.filter(p=>t.mandates.some(m=>m.id===p.mandate && m.members.includes(who)
    && !m.revoked && m.end>at));
  const permitted=row=>scoped.some(p=>p.id===row.project);
  const records=base.records;
  if(actor.role==='sponsor')records.control={owner:t.manifest.owner,operator:t.manifest.operator,
    delegatedUntil:t.delegatedUntil,transfer:t.transfer};
  if(['sponsor','icv'].includes(actor.role))records.projects=scoped.map(({id,title})=>({id,title}));
  if(['artist','sponsor','reviewer'].includes(actor.role)){
    records.applications=(t.applications??[]).filter(a=>actor.role!=='artist'||a.by===actor.id);
  }
  if(manager) {
    Object.assign(records,{orders:t.orders,agreements:t.agreements,opportunities:t.opportunities,
      quotes:t.quotes,statements:t.statements,journal:t.journal,claims:t.claims,mandates:t.mandates,
      adjustments:t.adjustments,rights:t.rights,parties:t.parties,ports:t.manifest.ports});
    base.metrics={leads:t.opportunities.length,partners:t.opportunities.filter(x=>x.state==='partner').length,
      openCases:t.tickets.filter(c=>!c.closed).length,uses:t.usage.length,bytes:mediaUsage(t),recordedBytes:t.bytes,queue:t.events.length-t.cursor};
    base.audit=auditFor(s,t.id).slice(-30);
  }
  if(actor.role==='support')Object.assign(records,{events:t.events.slice(t.cursor,t.cursor+20),
    tickets:t.tickets.map(c=>({...c,overdue:!c.closed&&at>=c.due}))});
  if(['reviewer','recovery'].includes(actor.role))records.checkpoints=t.restore;
  if(['artist','label'].includes(actor.role)){
    records.parties=t.parties.filter(p=>['artist','label'].includes(p.kind)).map(({id,name,kind})=>({id,name,kind}));
    records.albums=(t.albums??[]).filter(a=>a.by===actor.id);
    records.uploads=(t.uploads??[]).filter(u=>u.by===actor.id && permitted(u))
      .map(({id,project,digest,bytes,size})=>({id,project,digest,bytes,size}));
    records.invites=t.invites.filter(i=>i.invitee===who);
    records.orders=t.orders.filter(permitted);
    records.mandates=t.mandates.filter(m=>m.members.includes(who));
    records.releases=t.rights.filter(permitted);
    records.royalties=t.statements.filter(row=>records.releases.some(r=>r.id===row.release));
  }
  if(['artist','label','reviewer','producer','editor'].includes(actor.role)){
    base.production=scoped.map(progress);
    base.desks=desks;
    records.stages=t.stages.filter(permitted).map(({id,project})=>({id,project}));
    records.media=(t.media??[]).filter(permitted).map(({id,project,role,sha256,status})=>({id,project,role,sha256,status}));
  }
  if(actor.role==='editor')records.releases=t.rights.filter(permitted);
  if(actor.role==='producer'){
    records.agreements=t.agreements.filter(permitted);
    records.credits=scoped.map(({id,artist,label})=>({project:id,artist,label}));
  }
  if(['reviewer','icv','producer'].includes(actor.role)){
    records.jobs=t.jobs.filter(permitted);
    records.localWorkforce=s.enterprise.actors.filter(a=>a.tenant===t.id && a.role==='icv').map(a=>({
      identity:t.id+':'+a.id,active:a.active,authority:'Supervised software only',
      capability:'metadata-v1',review:'Independent reviewer required',
      assignments:records.jobs.filter(j=>j.worker===a.id).map(({id,state,qualification})=>({id,state,qualification}))
    }));
    records.assessments=(t.assessments??[]).filter(permitted);
    records.qualifications=t.qualifications.filter(permitted);
  }
  return base;
}

export function service(store,clock=Date.now) {
  return {
    state:who=>store.read(s=>dashboard(s,who,clock())),
    execute(who,{op,input={},key,revision}) {
      const at=clock();
      function run(s) {
        const {actor,t}=authorize(s,who,at);
        if(!reads.has(op))check(!t.transfer,'TRANSFER_FROZEN');
        check(op!=='trial' && input?.premium!==true && input?.subscription===undefined,'PAYMENT_DISABLED');
        check(allowed(actor).includes(op),'ACTION_DENIED');
        check(input && typeof input==='object' && !Array.isArray(input),'BAD_INPUT',422);
        const id=randomUUID();
        const ctx={s,t,actor,input,at,id,principal:subject=>s.enterprise.actors.find(a=>a.id===subject)};
        if(reads.has(op))return {data:commands[op].run(ctx),revision:t.revision};
        check(typeof key==='string' && /^[a-zA-Z0-9_-]{8,64}$/.test(key),'BAD_KEY',422);
        const digest=hash({op,input});
        const prior=t.receipts.find(r=>r.key===key && r.actor===who);
        if(prior){
          check(prior.digest===digest,'IDEMPOTENCY_CONFLICT',409);
          if(input.project)project(t,input.project,actor,at);
          return {receipt:prior.id,revision:t.revision,replayed:true};
        }
        check(revision===t.revision,'REVISION_CONFLICT',409);
        check(t.receipts.length<4000,'LOCAL_CAPACITY',409);

        if(['submitAssessment','assess','tool'].includes(op)){
          const source=op==='tool'?t.jobs.find(j=>j.id===input.job):
            op==='assess'?t.assessments?.find(a=>a.id===input.assessment):input;
          const p=project(t,source?.project,actor,at);
          ctx.fixture={metadata:{submissionKey:p.id,provenance:{source:'synthetic',reference:p.id},
            parties:[{id:'artist',name:t.parties.find(a=>a.id===p.artist).name}],
            release:{title:p.title,type:'single',artistIds:['artist']},tracks:[{title:p.title,position:1,artistIds:['artist']}]}};
        }
        if(op==='assess' && input.decision==='active'){
          check(integer(input.score,0,100)>=90 && input.critical===true,'RUBRIC_HELD');
          const invalid={...ctx.fixture.metadata,tracks:[]};
          check(!useTool('metadata-v1',invalid).valid,'ADVERSE_CASE_FAILED');
        }
        // The storage transaction holds the writer lock through reconciliation,
        // event, receipt and witness commit. Refusals discard the working copy.
        // Historical financial events are evidence only, never executable work.
        if(op==='processEvents'){
          const pending=t.events.find(e=>e.id===input.event);
          if(pending)check(Object.hasOwn(commands,pending.type) && !reads.has(pending.type),'EVENT_QUARANTINED');
        }
        const recorded=t.bytes;
        const before=mediaUsage(t);
        const data=commands[op].run(ctx);
        if(op==='assess' && data.status==='active'){
          data.review={score:input.score,critical:true,adverseRejected:true,tool:'metadata-v1'};
        }
        const after=reconcileMedia(t,before);
        const accounting=before!==after || recorded!==before
          ? {recorded,before,after,generated:after-before} : undefined;
        t.receipts.push({actor:who,id,key,digest});
        const sequence=++t.revision;
        if(op!=='processEvents')t.events.push({id,sequence:t.events.length+1,type:op,at,actor:who,
          institution:t.id,revision:sequence,digest:hash(data)});
        record(s,who,op,at,{tenant:t.id,receipt:id,...(accounting?{accounting}:{})});
        return {receipt:id,revision:sequence,data:op==='play'?playback(t,actor,at,data):data};
      }
      try {return reads.has(op)?store.read(run):store(run);}
      catch(error) {
        if(error instanceof Refusal && error.status!==401)store(s=>{
          const {t}=authorize(s,who,at);
          if(s.audit.length<10000)record(s,who,'denied',at,{tenant:t.id,reason:error.message});
        });
        throw error;
      }
    }
  };
}
