import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { equal, matchesPassword, passwordRecord, sessionStore } from '../admin/session.js';
import { profiles } from './profiles.js';

const files = {
  '/tester': ['index.html','text/html; charset=utf-8'],
  '/tester/client.js': ['client.js','text/javascript; charset=utf-8'],
  '/tester/style.css': ['../demo/demo.css','text/css; charset=utf-8'],
};
const headers = {
  'Content-Security-Policy': "default-src 'none'; script-src 'self'; connect-src 'self'; style-src 'self'; frame-ancestors 'none'; form-action 'none'; base-uri 'none'",
  'X-Frame-Options':'DENY','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer',
  'Cache-Control':'no-store','X-Robots-Tag':'noindex, nofollow',
};
const required = ['feature','expected','actual','classification','steps'];
const classifications = ['bug','usability','observation'];
async function body(req) {
  if(req.headers['content-type']!=='application/json') return;
  let size=0;
  const parts=[];
  for await(const bytes of req.iterator({destroyOnReturn:false})){
    size+=bytes.length;
    if(size>8192){req.resume();return;}
    parts.push(bytes);
  }
  try {
    const value=JSON.parse(Buffer.concat(parts).toString());
    if(value && typeof value==='object' && !Array.isArray(value)) return value;
  } catch {}
}

export function testerHandler(origin, invitations) {
  const accounts=new Map(invitations.map(({name,profile,password})=>[name,{profile,verifier:passwordRecord(password),notes:[]}]));
  const dummy=passwordRecord(randomUUID());
  const sessions=sessionStore('mm_tester','/tester');
  let attempts=0, resetAt=0;
  return async (req,res)=>{
    const reply=(status,data,extra={})=>{
      res.writeHead(status,{...headers,'Content-Type':'application/json; charset=utf-8',...extra});
      res.end(JSON.stringify(data));
    };
    const deny=(status=404)=>reply(status,{error:'Request unavailable'});
    try{
      const path=req.url.split('?')[0];
      if(req.method==='GET' && Object.hasOwn(files,path)){
        const [file,type]=files[path], content=await readFile(new URL(file,import.meta.url));
        res.writeHead(200,{...headers,'Content-Type':type});return res.end(content);
      }
      if(path!=='/tester/api')return deny();
      const {id,active}=sessions.read(req);
      const account=active && accounts.get(active.user);
      if(req.method==='GET'){
        if(!account)return deny(401);
        return reply(200,{profile:account.profile,...profiles[account.profile],csrf:active.csrf,submissions:account.notes});
      }
      if(req.method!=='POST')return deny(405);
      if(req.headers.origin!==origin)return deny(403);
      const data=await body(req);
      if(!data)return deny(400);
      if(data.operation==='sign-in'){
        if(Date.now()>=resetAt){attempts=0;resetAt=Date.now()+60000;}
        if(++attempts>20)return deny(429);
        if(typeof data.name!=='string'||typeof data.password!=='string'||data.password.length>128)return deny(400);
        const found=accounts.get(data.name);
        if(!matchesPassword(found?.verifier??dummy,data.password)||!found)return deny(401);
        return reply(200,{}, {'Set-Cookie':sessions.issue(id,data.name)});
      }
      if(!account||!sessions.valid(id,active))return deny(401);
      if(!equal(req.headers['x-tester-csrf'],active.csrf))return deny(403);
      if(data.operation==='sign-out')return reply(200,{}, {'Set-Cookie':sessions.end(id)});
      if(data.operation!=='submit')return deny();
      if(Object.keys(data).some(k=>!['operation','evidence',...required].includes(k)))return deny(400);
      if(required.some(k=>typeof data[k]!=='string'||!data[k].trim()||data[k].length>500) ||
        (data.evidence!==undefined && (typeof data.evidence!=='string'||data.evidence.length>500)) ||
        !profiles[account.profile].features.includes(data.feature) || !classifications.includes(data.classification))return deny(400);
      if(account.notes.length>=32)return deny(409);
      const record={id:randomUUID(),profile:account.profile,submittedAt:new Date().toISOString(),status:'submitted'};
      for(const k of required)record[k]=data[k].trim();
      if(data.evidence?.trim())record.evidence=data.evidence.trim();
      account.notes.push(record);
      return reply(201,record);
    }catch{if(!res.headersSent)deny(503);else res.end();}
  };
}
