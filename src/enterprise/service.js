import { relationships, verifyEdition } from '../identity/relationships.js';
import { reporting } from '../ops/reconcile.js';
import { assessments } from '../workforce/assessment.js';
import { intake } from '../media/intake.js';
import { randomUUID } from 'node:crypto';
import { hash } from '../recovery/ledger.js';
import { check, Refusal } from './authority.js';
import { actorFor } from '../governance/policy.js';
import { record, auditFor } from '../governance/audit.js';
import { identity } from '../identity/registry.js';
import { claims } from '../identity/claims.js';
import { workspaces } from './workspaces.js';
import { qualifications } from '../workforce/qualify.js';
import { tasks } from '../workforce/tasks.js';
import { projects } from '../studio/projects.js';
import { production } from '../studio/production.js';
import { handoff } from '../studio/handoff.js';
import { stages } from '../immersive/stage.js';
import { venues } from '../immersive/event.js';
import { eligible, rights } from '../platform/eligibility.js';
import { qualifiedReceipt } from '../platform/usage.js';
import { operations } from './operations.js';
import { commercial } from './commercial.js';
import { support } from '../ops/support.js';
import { finance } from '../finance/statements.js';
import { infrastructure } from '../infra/budget.js';
import { recovery } from '../governance/recovery-plan.js';

const commands={...relationships,...identity,...claims,...workspaces,...qualifications,...tasks,...projects,...production,
  ...handoff,...stages,...venues,...rights,...operations,...commercial,...support,...finance,...infrastructure,...recovery,...assessments,...intake,...reporting};
const queries=new Set(['resolveAlias','lineage','stageView','myStatements','cue','competencies','reconcileOps']);
const idFormat=/^[a-zA-Z0-9_-]{8,64}$/;

export function enterprise(store,fixture,clock=Date.now) {
  function envelope(s,who,op,at) {
    const {actor,t}=actorFor(s,who);
    const definition=Object.hasOwn(commands,op)?commands[op]:null;
    check(definition && [].concat(definition.role).includes(actor.role),'ACTION_DENIED');
    return {s,t,actor,at,fixture,run:definition.run,principal:id=>s.enterprise.actors.find(a=>a.id===id)};
  }
  function reviewed(t) {
    const grant=t.rights.findLast(r=>r.release===fixture.release.id);
    if(!grant?.candidate)return !t.candidates;
    const c=t.candidates.find(c=>c.id===grant.candidate);
    if(!c||c.localMedia||c.release!==grant.release||hash(c.assets)!==hash(grant.assets))return false;
    try {
      const graph=verifyEdition(t,c,fixture);
      if(!Object.hasOwn(grant,'relationshipDigest')&&!Object.hasOwn(c,'relationshipDigest'))return graph;
      return hash(graph)===grant.relationshipDigest && graph.artist===grant.artist &&
        graph.label===grant.label && graph.evidence===grant.evidence &&
        hash(graph.recordings)===hash(grant.recordings) ? graph : false;
    } catch {return false;}
  }
  return {
    store,
    execute(who,{op,input={},key,revision}) {
      const at=clock();
      if(queries.has(op))return store.read(s=>{
        const context=envelope(s,who,op,at);
        return {data:context.run({...context,input}),revision:context.t.revision};
      });
      try {
        return store(s=>{
          const context=envelope(s,who,op,at);
          const {t}=context;
          check(input && typeof input==='object' && !Array.isArray(input),'INVALID_INPUT',422);
          check(typeof key==='string' && idFormat.test(key),'BAD_REQUEST_KEY',422);
          const digest=hash({op,input});
          const prior=t.receipts.find(r=>r.key===key && r.actor===who);
          if(prior) {
            check(prior.digest===digest,'IDEMPOTENCY_CONFLICT',409);
            return {...prior.result,revision:t.revision,replayed:true};
          }
          check(t.revision===revision,'REVISION_CONFLICT',409);
          check(t.receipts.length<4000,'FIXTURE_CAPACITY',409);
          const id=randomUUID();
          const data=context.run({...context,input,id});
          const result={receipt:id,revision:++t.revision,data:structuredClone(data)};
          t.receipts.push({actor:who,key,digest,result});
          record(s,who,op,at,{tenant:t.id,receipt:id});
          return result;
        });
      } catch(error) {
        if(error instanceof Refusal && error.status!==401) {
          store(s=>{
            const {t}=actorFor(s,who);
            // Denials contain no submitted payload or foreign identifiers.
            if(s.audit.length<10000)record(s,who,'denied',at,{tenant:t.id,reason:error.message});
          });
        }
        throw error;
      }
    },
    state(who) {
      return store.read(s=>{
        const {actor,t}=actorFor(s,who);
        const allowed=Object.entries(commands).filter(([,cmd])=>[].concat(cmd.role).includes(actor.role)).map(([op])=>op);
        const ownProjects=t.projects.filter(p=>t.mandates.some(m=>m.id===p.mandate &&
          !m.revoked && m.end>clock() && m.members.includes(actor.id)));
        const supervisor=['sponsor','reviewer','finance','support','recovery','editor'].includes(actor.role);
        const visible={
          projects:supervisor?t.projects:ownProjects,
          ...(supervisor?{mandates:t.mandates,parties:t.parties,opportunities:t.opportunities,
            candidates:t.candidates,rights:t.rights,qualificationCount:t.qualifications.length,
            jobs:t.jobs.map(({id,state})=>({id,state})),usage:t.usage.length,tickets:t.tickets,
            agreements:t.agreements,statements:t.statements,restore:t.restore,
            assessmentCount:t.assessments?.length??0,
            mediaCount:t.media?.length??0,
            qualificationStates:t.qualifications.map(q=>({id:q.id,status:q.end<=clock()?'expired':q.status??'legacy'}))}:{}),
        };
        return {actor:actor.id,role:actor.role,tenant:t.id,revision:t.revision,allowed,
          records:visible,...(supervisor?{tip:s.ledger.tip,audit:auditFor(s,t.id).slice(-30)}:{})};
      });
    },
    discovery(releases,query,offset) {return fixture.search(releases,query,offset);},
    evaluator() {
      // One verified authority read per projection, never shared across requests.
      const t=store.read(s=>s.enterprise.tenants[0]), at=clock();
      const valid=reviewed(t);
      return (release,asset,territory,evidence)=>release!==fixture.release.id ||
        (valid && (!fixture.release.decision || evidence===fixture.release.decision.evidenceHash) &&
          eligible(t,release,asset,territory,at));
    },
    permits(release,asset,territory) {
      // This is an additional veto; the legacy listener checks still run.
      if(release!==fixture.release.id)return true;
      return store.read(s=>reviewed(s.enterprise.tenants[0])&&eligible(s.enterprise.tenants[0],release,asset,territory,clock()));
    },
    delivery(asset,range,method,actor,consent) {
      if(asset.releaseId!==fixture.release.id)return;
      const at=clock(), day=new Date(at).toISOString().slice(0,10);
      const event=qualifiedReceipt({method,bytes:range.length,consent,listener:actor,version:asset.id,release:asset.releaseId,day});
      if(!event)return;
      store(s=>{
        const t=s.enterprise.tenants[0];
        const permit=t.rights.findLast(r=>r.release===event.release);
        const graph=reviewed(t);
        check(permit&&graph&&eligible(t,event.release,asset,'US',at),'USAGE_HELD');
        const credit=graph.recordings.find(r=>r.version===event.version);
        check(credit&&credit.sha256===asset.sha256&&credit.recording===asset.recordingId,'USAGE_CONFLICT',409);
        Object.assign(event,credit,{permit:permit.id,candidate:permit.candidate,artist:graph.artist,
          label:graph.label,relationshipDigest:hash(graph),evidence:graph.evidence});
        if(t.usage.some(u=>u.id===event.id))return;
        check(t.usage.length<5000,'USAGE_CAPACITY',409);
        t.usage.push(event);t.revision++;
        record(s,'listener-delivery','qualified_preview',at,{tenant:t.id,receipt:event.id});
      });
    },
  };
}
