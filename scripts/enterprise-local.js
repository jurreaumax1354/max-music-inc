import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { initialize } from '../support/enterprise-fixture.js';
import { enterprise } from '../src/enterprise/service.js';
import { router } from '../src/enterprise/router.js';
import { createListener } from '../src/listen/http.js';

if(!['development','test'].includes(process.env.NODE_ENV ?? 'development'))throw Error('Local only');
if(!process.env.MAX_MUSIC_ENTERPRISE_DIR)throw Error('Set an isolated MAX_MUSIC_ENTERPRISE_DIR');
const port=process.env.PORT??'3015';
if(!/^\d{1,5}$/.test(port)||Number(port)>65535)throw Error('Invalid port');
const root=resolve(process.env.MAX_MUSIC_ENTERPRISE_DIR);
const {store,fixture,credentials}=await initialize(root);
const service=enterprise(store,fixture);
const listener=createListener(root,service);
const operators=router(service,credentials);
const server=createServer(async(req,res)=>{
  const path=req.url.split('?')[0];
  try {
    if(path==='/listen'||path.startsWith('/listen/'))return await listener(req,res,path);
    if(path.startsWith('/enterprise'))return await operators(req,res,path);
    if(path==='/readyz')return res.writeHead(200).end('WP014 local fixture ready');
    res.writeHead(404).end();
  } catch {
    if(!res.headersSent)res.writeHead(503).end('Local fixture unavailable');
    else res.destroy();
  }
});
server.listen(Number(port),'127.0.0.1',()=>console.log(JSON.stringify({port:server.address().port,scope:'synthetic'})));
for(const signal of ['SIGTERM','SIGINT'])process.once(signal,()=>server.close());
