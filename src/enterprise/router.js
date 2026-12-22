import {authBudget} from '../platform/limits.js';
import { readFileSync } from 'node:fs';
import { equal, matchesPassword, sessionStore } from '../admin/session.js';
import { check, Refusal } from './authority.js';

const files=new Map([
  ['/enterprise',['index.html','text/html']], ['/enterprise/app.js',['app.js','text/javascript']],
  ['/enterprise/style.css',['style.css','text/css']],
]);
export function router(service,credentials,institution) {
  const admit=authBudget();
  const sessions=sessionStore(institution?'mm_'+institution:'mm_enterprise','/enterprise');
  const entries=new Map(files);
  if(institution){
    entries.delete('/enterprise');
    entries.set('/enterprise/app.js',['../../institution/app.js','text/javascript']);
    entries.set('/enterprise/studio.css',['../../institution/studio.css','text/css']);
  }
  return async(req,res,path)=>{
    const respond=(status,value)=>res.writeHead(status,{'Content-Type':'application/json'}).end(JSON.stringify(value));
    res.setHeader('Cache-Control','no-store');
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Content-Security-Policy',"default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'self'");
    if(institution)res.setHeader('Content-Security-Policy',
      "default-src 'self'; media-src 'self' blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'");
    if(institution && path==='/enterprise' && req.method==='GET')
      return res.writeHead(302,{Location:'/listen#studio'}).end();
    const file=entries.get(path);
    if(req.method==='GET' && file)return res.writeHead(200,{'Content-Type':file[1]})
      .end(readFileSync(new URL('ui/'+file[0],import.meta.url)));
    try {
      const {id,active}=sessions.read(req);
      if(req.method==='GET' && path==='/enterprise/state') {
        check(active,'SIGN_IN',401);
        return respond(200,{...service.state(active.user),csrf:active.csrf});
      }
      if(req.method!=='POST' || !['/enterprise/login','/enterprise/action','/enterprise/logout'].includes(path))return respond(404,{error:'NOT_FOUND'});
      check(req.headers['content-type']==='application/json' &&
        [undefined,'same-origin'].includes(req.headers['sec-fetch-site']),'INVALID_REQUEST');
      let limit=8192;
      const chunks=[];
      let length=0;
      for await(const part of req) {
        length+=part.length;
        if(length>limit && limit===8192 && path==='/enterprise/action' && active &&
          equal(req.headers['x-enterprise-csrf'],active.csrf) && service.state(active.user).role==='producer') limit=1405000;
        check(length<=limit,'REQUEST_TOO_LARGE',413);
        chunks.push(part);
      }
      let input;
      try { input=JSON.parse(Buffer.concat(chunks)); } catch {return respond(400,{error:'INVALID_JSON'});}
      check(input && typeof input==='object' && !Array.isArray(input),'INVALID_REQUEST',422);
      check(length<=8192 || input.op==='intakeAsset','REQUEST_TOO_LARGE',413);
      if(path==='/enterprise/login') {
        check(admit(res),'RATE_LIMIT',429);
        const credential=credentials.get(input.actor);
        check(credential && typeof input.key==='string' && input.key.length<=128 &&
          matchesPassword(credential,input.key),'SIGN_IN',401);
        service.state(input.actor);
        res.setHeader('Set-Cookie',sessions.issue(id,input.actor));return respond(200,{ok:true});
      }
      check(sessions.valid(id,active) && equal(req.headers['x-enterprise-csrf'],active.csrf),'SIGN_IN',401);
      if(path==='/enterprise/logout') {
        res.setHeader('Set-Cookie',sessions.end(id));return respond(200,{ok:true});
      }
      return respond(200,service.execute(active.user,input));
    } catch(error) {
      return respond(error instanceof Refusal?error.status:503,{error:error instanceof Refusal?error.message:'UNAVAILABLE'});
    }
  };
}
