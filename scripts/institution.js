import { audience as studioAudience } from '../src/institution/audience.js';
import { redirects } from '../src/platform/worker.js';
import { prepareListener } from '../src/listen/bootstrap.js';
import { createListener } from '../src/listen/http.js';
import { createServer } from 'node:http';
import { openStorage } from '../src/admin/storage.js';
import { validate } from '../src/listen/continuity.js';
import { resolve } from 'node:path';
import { initialize } from '../src/institution/local.js';
import { router } from '../src/enterprise/router.js';

const {MUSIC_ROOT,MUSIC_ID,MUSIC_MODEL,MUSIC_OWNER,MUSIC_OPERATOR,MUSIC_DELEGATION}=process.env;
if(!MUSIC_ROOT || !['development','test'].includes(process.env.NODE_ENV??'development'))
  throw Error('Local institution requires MUSIC_ROOT');
const port=Number(process.env.PORT??3035);
if(!Number.isInteger(port)||port<1||port>65535)throw Error('Invalid port');
const {service,credentials,store}=initialize(resolve(MUSIC_ROOT),{institution:MUSIC_ID,model:MUSIC_MODEL,
  owner:MUSIC_OWNER,operator:MUSIC_OPERATOR,delegation:MUSIC_DELEGATION});
const audience=resolve(MUSIC_ROOT,'audience');
prepareListener(audience);
const listener=createListener(audience,undefined,true,studioAudience(store));
const handle=router(service,credentials,MUSIC_ID);
const library=openStorage(resolve(audience,'library'));
const catalog=openStorage(resolve(audience,'catalog'));
let failed=false;
function report(unavailable){
  if(unavailable!==failed){
    failed=unavailable;
    console.error(JSON.stringify({at:new Date().toISOString(),event:failed?'dependency_failed':'dependency_restored'}));
  }
}
createServer(async(req,res)=>{
  if(req.headers.host!=='127.0.0.1:'+port || (req.headers.origin && req.headers.origin!=='http://127.0.0.1:'+port))
    return res.writeHead(403).end();
  const path=req.url.split('?')[0];
  if(redirects.has(path))return res.writeHead(302,{Location:redirects.get(path)}).end();
  if(path==='/healthz')return res.writeHead(200).end('OK');
  try {
    if(path==='/readyz'){
      store.read(()=>true);
      library.read(validate);
      catalog.read(()=>true);
      report(false);
      return res.writeHead(200).end('Local institution');
    }
    if(path==='/listen'||path.startsWith('/listen/'))await listener(req,res,path);
    else await handle(req,res,path);
  }
  catch {
    report(true);
    if(res.headersSent)return res.destroy();
    res.writeHead(503).end();
  }
}).listen(port,'127.0.0.1',()=>console.log('Local institution ready'));
