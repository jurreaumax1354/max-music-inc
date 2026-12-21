import { check, get, mandate, project, operation as op, text } from '../enterprise/authority.js';
export const projects={
  brief:op('artist',({t,actor,input,id,at})=>{
    const grant=mandate(t,input.mandate,actor,at);
    const membership=t.affiliations.find(a=>a.actor===actor.id);
    check(membership,'AFFILIATION_REQUIRED');
    const label=get(t.parties,input.label);
    check(label.kind==='label' && t.affiliations.some(a=>a.party===label.id && grant.members.includes(a.actor)),
      'LABEL_MANDATE_REQUIRED');
    const row={id,mandate:grant.id,artist:membership.party,label:label.id,title:text(input.title),
      goal:text(input.goal),owner:actor.id,revision:1};
    t.projects.push(row);return row;
  }),
  reviseBrief:op('producer',({t,actor,input,at})=>{
    const row=project(t,input.project,actor,at);
    row.goal=text(input.goal);row.revision++;return row;
  }),
};
