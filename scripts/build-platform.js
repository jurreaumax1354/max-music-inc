import {mkdirSync,readFileSync,writeFileSync,renameSync,rmSync,mkdtempSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {assets} from '../src/platform/worker.js';
import {shell} from '../src/platform/shell.js';

// Check the selection before touching either output tree. An override of the
// Worker name alone must never make a different application look canonical.
const config=JSON.parse(readFileSync('wrangler.jsonc','utf8'));
const pkg=JSON.parse(readFileSync('package.json','utf8'));
const root='.platform-build';
if(config.name!=='max-music-inc' || pkg.name!==config.name ||
   config.main!=='./src/platform/worker.js' || config.build?.command!=='npm run build' ||
   pkg.scripts.build!=='node scripts/build-platform.js' ||
   config.assets?.directory!=='./'+root+'/public' || config.assets.binding!=='ASSETS' ||
   config.assets.run_worker_first!==true || config.assets.html_handling!=='none' ||
   config.assets.not_found_handling!=='none'){
  throw Error('Canonical Worker configuration mismatch');
}
const required=['/listen/index.html','/listen/app.js','/listen/style.css',
  '/listen/room.js','/listen/room-config.js','/listen/room-scene.js','/listen/sleeve.js',
  '/enterprise/app.js','/enterprise/studio.css',
  ...Array.from({length:10},(_,i)=>'/listen/art/'+i+'.jpg')];
const paths=new Set(assets.values());
if(paths.size!==required.length || required.some(file=>!paths.has(file))){
  throw Error('Canonical asset inventory mismatch');
}
mkdirSync(root,{recursive:true});
const stage=mkdtempSync(root+'/stage-');
const manifest={};
try {
  for(const file of assets.values()){
    const data=file.endsWith('.html')
      ? shell(name=>readFileSync('src/listen/'+name,'utf8'))
      : readFileSync('src'+file.replace('/enterprise/','/institution/'));
    if(!data.length || (file.endsWith('.html') &&
      (!data.includes('id="institution"') || !data.includes('/enterprise/app.js') ||
       !data.includes('/listen/app.js') || data.includes('demo.js')))){
      throw Error('Invalid canonical asset: '+file);
    }
    mkdirSync(stage+file.slice(0,file.lastIndexOf('/')),{recursive:true});
    writeFileSync(stage+file,data);
    manifest[file]={bytes:Buffer.byteLength(data),sha256:createHash('sha256').update(data).digest('hex')};
  }
  rmSync(root+'/public',{recursive:true,force:true});
  renameSync(stage,root+'/public');
  writeFileSync(root+'/manifest.json',JSON.stringify(manifest,null,2));
  console.log('Built',config.name,config.main,paths.size,'assets in',config.assets.directory);
  console.log('Manifest SHA256:',createHash('sha256').update(JSON.stringify(manifest,null,2)).digest('hex'));
} finally {
  rmSync(stage,{recursive:true,force:true});
}
