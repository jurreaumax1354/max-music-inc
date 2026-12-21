import { check, get, operation as op, project, text } from '../enterprise/authority.js';
import { hash } from '../recovery/ledger.js';
import { currentAsset, manifest } from '../media/intake.js';
import { validateRoom } from '../listen/room-config.js';

function unique(rows, id) {
  const row=get(rows,id);
  check(rows.filter(r=>r.id===id).length===1,'AMBIGUOUS_ID',409);
  return row;
}

const aliasKey=value=>text(value,64).normalize('NFKC').toLowerCase();
export const relationships={
  composition:op('editor',({t,input,id,actor,at})=>{
    const p=project(t,input.project,actor,at);
    const works=t.works??=[];
    const reference=text(input.reference);
    check(!works.some(w=>w.project===p.id&&w.reference===reference),'DUPLICATE_WORK',409);
    const work={id,project:p.id,reference,title:text(input.title),by:actor.id,at};
    works.push(work);
    return work;
  }),
  bindAlias:op('reviewer',({t,input,id,actor,at})=>{
    const party=unique(t.parties,input.party);
    if(party.project) project(t,party.project,actor,at);
    const key=aliasKey(input.alias);
    check(/^[a-z0-9][a-z0-9._:-]{1,63}$/.test(key),'INVALID_ALIAS',422);
    const aliases=t.aliases??=[];
    const prior=aliases.find(a=>a.key===key);
    check(!prior,prior?.party===party.id?'DUPLICATE_ALIAS':'CONFLICTING_ALIAS',409);
    const binding={id,key,party:party.id,kind:party.kind,by:actor.id,at,evidence:text(input.evidence)};
    aliases.push(binding);
    return binding;
  }),
  resolveAlias:op('reviewer',({t,input,actor,at})=>{
    const key=aliasKey(input.alias);
    const rows=(t.aliases??[]).filter(a=>a.key===key);
    check(rows.length===1,'ALIAS_UNRESOLVED',404);
    const [binding]=rows;
    const party=unique(t.parties,binding.party);
    if(party.project) project(t,party.project,actor,at);
    check(binding.kind===party.kind,'CONFLICTING_ALIAS',409);
    return {binding:binding.id,party:party.id,kind:party.kind};
  }),
  lineage:op(['editor','reviewer'],({t,input,fixture,actor,at})=>{
    const c=unique(t.candidates,input.candidate);
    project(t,c.project,actor,at);
    const graph=verifyEdition(t,c,fixture);
    const grants=t.rights.filter(r=>r.candidate===c.id);
    return {graph,grants,claims:t.claims.filter(r=>r.subject===c.release),
      uses:t.usage.filter(u=>u.candidate===c.id),distributionReady:false};
  }),
};

export function scenePins(t,p,ids=[]) {
  check(Array.isArray(ids)&&ids.length<=8&&new Set(ids).size===ids.length,'INVALID_SCENE_INPUT',422);
  return ids.map(id=>{
    const a=unique(t.media??[],id);
    check(a.project===p.id&&a.role==='artwork'&&currentAsset(a,t.media),'SCENE_ASSET_HELD',409);
    return {id,sha256:a.sha256,version:a.version};
  });
}

export function checkScene(t,stage) {
  validateRoom(stage.config);
  check(hash(stage.asset)===hash(stage.config.asset),'SCENE_ASSET_HELD',409);
  const pins=stage.visuals??[];
  check(hash(pins)===hash(scenePins(t,unique(t.projects,stage.project),pins.map(a=>a.id))),
    'SCENE_ASSET_HELD',409);
}

// Build from the actual tenant tables. Edges name their source and target kinds;
// the edition UUID is the admission receipt, not a mutable release title.
export function edition(t,c,fixture) {
  const p=unique(t.projects,c.project), d=unique(t.deliverables,c.deliverable);
  const take=unique(t.takes,d.take), job=unique(t.jobs,d.task), q=unique(t.qualifications,job.qualification);
  const stage=unique(t.stages,d.stage);
  checkScene(t,stage);
  check([d,take,job,stage].every(x=>x.project===p.id&&x.brief===p.revision)&&
    d.status==='accepted'&&job.state==='accepted'&&q.worker===job.worker&&q.tool===job.tool&&
    t.members.includes(q.worker)&&stage.id===c.stage&&hash([take,stage,job.result])===d.pin&&
    d.pin===c.pin&&hash(c.assets)===hash(take.assets),'STALE_RELATIONSHIP',409);
  const artist=unique(t.parties,p.artist), label=unique(t.parties,p.label);
  check(artist.kind==='artist'&&label.kind==='label','PARTY_KIND',409);
  const release=c.localMedia?new Map(t.studioCatalog.releases).get(c.release):fixture.release;
  check(release?.id===c.release&&release.state==='restricted'&&!release.distributionReady,'INVALID_RELEASE',409);
  check(release.tracks.length>0&&release.tracks.length===release.recordings.length&&
    new Set(release.tracks.map(x=>x.recordingId)).size===release.tracks.length&&
    release.tracks.every((x,i)=>x.position===i+1),'PLACEMENT_CONFLICT',409);
  const links=[];
  const link=(from,type,to,details={})=>links.push({from,type,to,...details});
  link(p.id,'artist',artist.id);
  link(p.id,'label',label.id);
  link(p.id,'mandate',p.mandate);
  link(p.id,'delivers',d.id,{brief:p.revision,pin:d.pin,reviewer:d.reviewer});
  link(d.id,'usesTake',take.id);
  if(take.parent){
    check(unique(t.takes,take.parent).project===p.id,'PARENT_SCOPE');
    link(take.id,'revises',take.parent);
  }
  link(d.id,'usesAssignment',job.id);
  link(job.id,'performedBy',q.worker,{qualification:q.id,tool:q.tool});
  link(d.id,'usesScene',stage.id,{version:stage.version,digest:hash(stage)});
  link(stage.id,'environment',stage.config.id,{version:stage.config.version});
  link(stage.config.id,'cover',stage.asset.id,{asset:stage.asset});
  link(d.id,'admittedAs',c.id);
  link(c.id,'editionOf',release.id,{source:release.provenance});
  const credits=new Set([p.artist]);
  const seen=new Set();
  function asset(pin,from,type) {
    const a=unique(t.media??[],pin.id);
    check(a.project===p.id&&a.sha256===pin.sha256&&currentAsset(a,t.media)&&
      (!pin.format||hash(pin)===hash(manifest(a))),'STALE_ASSET',409);
    link(from,type,a.id,{version:a.version,sha256:a.sha256,role:a.role,source:a.provenance});
    if(seen.has(a.id))return;
    seen.add(a.id);
    const party=unique(t.parties,a.credit);
    check([p.artist,p.label].includes(party.id)||(party.project===p.id&&party.kind==='contributor'&&
      party.creditState==='confirmed'),'CREDITS_HELD',409);
    link(a.id,'creditedTo',party.id,{review:party.creditEvidence??null});
    if(a.format==='audio/wav')credits.add(a.credit);
    if(a.parent){
      const parent=unique(t.media,a.parent);
      check(parent.project===p.id&&parent.version+1===a.version&&parent.role===a.role,'STALE_PARENT',409);
      link(a.id,'revises',parent.id,{sha256:parent.sha256});
    }
    for(const source of a.sources??[])asset(source,a.id,'mixedFrom');
  }
  for(const pin of stage.visuals??[])asset(pin,stage.id,'sceneVisual');
  if(c.localMedia)for(const pin of c.assets)asset(pin,take.id,'usesAsset');
  if(c.works)check(Array.isArray(c.works)&&c.works.length===release.tracks.length,'WORK_COUNT',422);
  const recordings=release.tracks.map(({position,recordingId},index)=>{
    const recording=unique(release.recordings,recordingId);
    const media=c.localMedia?c.assets.find(a=>a.role==='master'):release.media.find(a=>a.recordingId===recordingId);
    check(media&&c.assets.some(a=>a.id===media.id&&a.sha256===media.sha256),'UNBOUND_RECORDING',409);
    const work=c.works?unique(t.works??[],c.works[index]):{id:'work:'+recording.id,project:p.id,reference:c.pin};
    check(work.project===p.id,'WORK_SCOPE');
    link(c.id,'track',recording.id,{position});
    link(recording.id,'embodies',work.id,{reference:work.reference});
    link(recording.id,'master',media.id,{sha256:media.sha256});
    for(const party of credits)link(recording.id,'creditedTo',party);
    return {recording:recording.id,composition:work.id,version:media.id,sha256:media.sha256,credits:[...credits]};
  });
  return {tenant:t.id,project:p.id,edition:c.id,release:release.id,artist:p.artist,label:p.label,
    evidence:release.decision?.evidenceHash??null,links,recordings};
}

export function verifyEdition(t,c,fixture) {
  const graph=edition(t,c,fixture);
  // Pre-WP016 candidates can be reconstructed from their accepted pins;
  // no new dependency may be backfilled into an unpinned legacy version.
  if(!Object.hasOwn(c,'relationshipDigest')) {
    check(!c.works&&!unique(t.stages,c.stage).visuals,'LEGACY_DEPENDENCY',409);
  } else check(c.relationshipDigest===hash(graph),'RELATIONSHIP_CONFLICT',409);
  return graph;
}
