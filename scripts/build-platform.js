import {mkdirSync,readFileSync,writeFileSync,renameSync,rmSync,mkdtempSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {assets} from '../src/platform/worker.js';
import {shell} from '../src/platform/shell.js';

const root='.platform-build';
mkdirSync(root,{recursive:true});
const stage=mkdtempSync(root+'/stage-');
const manifest={};
try {
  for(const file of assets.values()){
    const data=file.endsWith('.html')
      ? shell(name=>readFileSync('src/listen/'+name,'utf8'))
      : readFileSync('src'+file.replace('/enterprise/','/institution/'));
    mkdirSync(stage+file.slice(0,file.lastIndexOf('/')),{recursive:true});
    writeFileSync(stage+file,data);
    manifest[file]={bytes:Buffer.byteLength(data),sha256:createHash('sha256').update(data).digest('hex')};
  }
  rmSync(root+'/public',{recursive:true,force:true});
  renameSync(stage,root+'/public');
  writeFileSync(root+'/manifest.json',JSON.stringify(manifest,null,2));
} finally {
  rmSync(stage,{recursive:true,force:true});
}
