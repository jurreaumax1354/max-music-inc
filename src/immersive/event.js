import { checkScene } from '../identity/relationships.js';
import { check, get, project, live, operation as op } from '../enterprise/authority.js';
export const venues={
  rehearsal:op('producer',({t,input,id,actor,at})=>{
    const stage=get(t.stages,input.stage);
    checkScene(t,stage);
    project(t,stage.project,actor,at);
    const row={id,stage:stage.id,project:stage.project,mode:'private',capture:false,replay:false};
    t.rehearsals.push(row);return row;
  }),
  admitAudience:op('producer',({t,input,id,actor,at,principal})=>{
    const event=get(t.rehearsals,input.event);
    project(t,event.project,actor,at);
    const person=principal(input.person);
    check(person?.active&&person.tenant===t.id&&person.role==='observer','AUDIENCE_DENIED');
    event.audience??=[];
    check(!event.audience.some(x=>x.actor===person.id&&live(x,at)),'AUDIENCE_ALREADY_ADMITTED',409);
    const row={id,actor:person.id,start:at,end:at+900000,revoked:false};
    event.audience.push(row);return {id,event:event.id,end:row.end};
  }),
  moderate:op('support',({t,input,actor,at})=>{
    const event=get(t.rehearsals,input.event), seat=get(event.audience??[],input.seat);
    check(!seat.revoked,'AUDIENCE_DENIED');
    seat.revoked=true;seat.moderation={by:actor.id,at,reason:'local-rehearsal-hold'};
    return {id:seat.id,revoked:true};
  }),
  cue:op(['producer','artist','observer'],({t,input,actor,at})=>{
    const event=get(t.rehearsals,input.event);
    if(actor.role==='observer'){
      const projectRow=get(t.projects,event.project);
      check(live(get(t.mandates,projectRow.mandate),at) &&
        event.audience?.some(seat=>seat.actor===actor.id&&live(seat,at)),'AUDIENCE_DENIED');
    } else project(t,event.project,actor,at);
    check(input.purpose==='rehearsal','REPLAY_HELD');
    const stage=get(t.stages,event.stage);
    checkScene(t,stage);
    return {id:event.id,cuts:stage.cuts,media:'held'};
  }),
};
