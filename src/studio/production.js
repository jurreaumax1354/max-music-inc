import { currentAsset, manifest, storedAssets } from '../media/intake.js';
import { hash } from '../recovery/ledger.js';
import { check, distinct, get, project, operation as op, text } from '../enterprise/authority.js';
export const production={
  take:op('producer',({t,actor,input,id,at,fixture})=>{
    const p=project(t,input.project,actor,at);
    const previous=input.parent?get(t.takes,input.parent):null;
    check(!previous||previous.project===p.id,'PARENT_SCOPE');
    let assets=fixture.pins,qc='PCM16 verified';
    if(input.assets!==undefined){
      check(Array.isArray(input.assets)&&input.assets.length>0&&input.assets.length<=8&&
        new Set(input.assets).size===input.assets.length,'MEDIA_SELECTION',422);
      const records=input.assets.map(id=>get(storedAssets(t),id));
      check(records.every(a=>a.project===p.id&&currentAsset(a,storedAssets(t)))&&
        records.filter(a=>a.role==='master').length===1,'MEDIA_INTEGRITY',422);
      assets=records.map(manifest);qc='Independent media review and integrity verified';
    } else check(fixture.verify(),'MEDIA_INTEGRITY',422);
    const row={id,project:p.id,brief:p.revision,parent:previous?.id??null,by:actor.id,
      arrangement:text(input.arrangement),edit:text(input.edit),assets,qc};
    t.takes.push(row);return row;
  }),
  deliverable:op('producer',({t,actor,input,id,at})=>{
    const take=get(t.takes,input.take), stage=get(t.stages,input.stage);
    const p=project(t,take.project,actor,at);
    const job=get(t.jobs,input.job);
    check(stage.project===p.id && stage.brief===p.revision && take.brief===p.revision &&
      job.project===p.id && job.brief===p.revision && job.state==='accepted','STALE_INPUT',409);
    const row={id,project:p.id,brief:p.revision,take:take.id,stage:stage.id,task:job.id,
      pin:hash([take,stage,job.result]),by:actor.id,status:'review'};
    t.deliverables.push(row);return row;
  }),
  accept:op('reviewer',({t,input,actor,at})=>{
    const row=get(t.deliverables,input.deliverable);
    const p=project(t,row.project,actor,at);
    distinct(actor,row.by);
    check(row.status==='review' && row.brief===p.revision && input.pin===row.pin,'PIN_CONFLICT',409);
    row.status='accepted';row.reviewer=actor.id;return row;
  }),
};
