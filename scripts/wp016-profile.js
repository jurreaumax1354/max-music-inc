import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openStorage, serialize } from '../src/admin/storage.js';
import { seed } from '../src/listen/fixtures.js';
import { search } from '../src/platform/discovery.js';
const dir=mkdtempSync(join(tmpdir(),'profile-'));
try {
  const store=openStorage(join(dir,'catalog'),{reuseCatalog:true});
  store(seed);
  const snapshot=store.read(s=>s);
  const rows=snapshot.releases.map(([,r])=>({title:r.title,artist:r.parties[0].name,
    tracks:r.media?.map(m=>({version:m.id}))??[]}));
  for(const [name,count,run] of [
    ['verified read',30,()=>store.read(s=>s.audit.length)],
    ['snapshot serialization',30,()=>serialize(snapshot)],
    ['filter + response JSON only (projected shape)',10000,()=>JSON.stringify(search(rows,'Afterglow'))],
  ]){
    const start=performance.now();
    for(let i=0;i<count;i++)run();
    console.log(name,count,'mean ms',(performance.now()-start)/count);
  }
} finally {rmSync(dir,{recursive:true,force:true});}
