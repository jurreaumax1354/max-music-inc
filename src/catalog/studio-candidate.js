import { createIngestionStore } from './ingestion.js';
import { check, get, text } from '../enterprise/authority.js';
import { storedAssets } from '../media/intake.js';

export function admitStudioMedia(t,project,take,deliverable,input,actor) {
  const master=take.assets.find(a=>a.role==='master');
  check(master,'MASTER_REQUIRED',422);
  const sources=take.assets.flatMap(a=>a.sources??[]).map(pin=>get(storedAssets(t),pin.id));
  const ids=[...new Set([...take.assets,...sources].map(a=>a.credit))];
  const parties=[...new Set([project.artist,...ids])].map(id=>get(t.parties,id));
  check(parties.every(p=>p.id===project.artist||p.id===project.label||
    (p.project===project.id&&p.kind==='contributor'&&p.creditState==='confirmed')),
    'CREDITS_HELD',409);
  const label=get(t.parties,project.label);
  const store=createIngestionStore(t.studioCatalog,actor.id);
  const {id,kind}=store.submit({
    submissionKey:deliverable.id,provenance:{source:'synthetic',reference:deliverable.pin},
    parties:parties.map(({id,name})=>({id,name})),labels:[{id:label.id,name:label.name}],
    release:{title:text(input.title),type:'single',artistIds:[project.artist],labelId:label.id},
    tracks:[{title:text(input.track),position:1,artistIds:[project.artist],
      contributors:ids.filter(id=>id!==project.artist&&id!==project.label).map(partyId=>({partyId,role:'other'})),
      durationMs:Math.round(master.metadata.durationMs)}],
  });
  check(kind==='accepted','STUDIO_METADATA_HELD',422);
  t.studioCatalog=store.snapshot();
  return store.submission(id).releaseId;
}
