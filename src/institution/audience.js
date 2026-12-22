import { actorFor } from '../governance/policy.js';
import { catalogue, playback } from './release.js';
import { bytes } from './studio.js';
import { byteRange } from '../media/assets.js';

// One approved Studio master per immutable edition. Never expose project files
// or membership records to the listener projection.
export function audience(store, clock=Date.now) {
  return (territory, version, range) => store.read(snapshot=>{
    const {t,actor}=actorFor(snapshot,'listener');
    const at=clock();
    const subject={...actor,territory};
    const eligible=catalogue(t,subject,at);
    if(version!==undefined){
      if(!eligible.some(row=>row.id===version))return;
      const {asset}=playback(t,subject,at,{release:version});
      const body=bytes(asset);
      const bounds=byteRange(range,body.length);
      const headers={'Accept-Ranges':'bytes'};
      if(!bounds)return {status:416,headers:{'Content-Range':'bytes */'+body.length}};
      const [start,end]=bounds;
      if(range)headers['Content-Range']='bytes '+start+'-'+end+'/'+body.length;
      return {status:range?206:200,headers,audio:body.subarray(start,end+1)};
    }
    return eligible.map(({id,title,artist,genre})=>{
      const r=t.rights.find(item=>item.id===id);
      const project=t.projects.find(item=>item.id===r.project);
      const party=t.parties.find(item=>item.id===project.artist);
      return {id,title,artist,artistId:party.id,bio:party.bio,album:r.album,genre,art:r.art??0,type:'single',
        tracks:[{position:1,id:project.id,title,duration:2000,state:'available',version:id}]};
    });
  });
}
