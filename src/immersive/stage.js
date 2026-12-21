import { scenePins, checkScene } from '../identity/relationships.js';
import { check, get, project, operation as op, text, integer } from '../enterprise/authority.js';
import { horizon, validateRoom } from '../listen/room-config.js';
import { visual } from './registry.js';
import { shots } from './storyboard.js';
export const stages={
  stage:op('producer',({t,input,id,actor,at})=>{
    const p=project(t,input.project,actor,at);
    check(Array.isArray(input.cameras) && input.cameras.length>=2 && input.cameras.length<=8,'INVALID_CAMERAS',422);
    const cameras=input.cameras.map(v=>({name:text(v.name,32),x:integer(v.x,-3,3),z:integer(v.z,7,11)}));
    check(new Set(cameras.map(c=>c.name)).size===cameras.length,'DUPLICATE_CAMERA',422);
    const config=validateRoom({...horizon,title:'Horizon Stage',theme:'dusk',light:.9});
    const row={id,project:p.id,brief:p.revision,version:1,config,asset:visual,cameras,cuts:shots(cameras,input.cuts)};
    if(input.visuals!==undefined)row.visuals=scenePins(t,p,input.visuals);
    t.stages.push(row);return row;
  }),
  stageView:op(['producer','reviewer','artist'],({t,input,actor,at})=>{
    const row=get(t.stages,input.stage);
    project(t,row.project,actor,at);
    checkScene(t,row);
    return row;
  }),
};
