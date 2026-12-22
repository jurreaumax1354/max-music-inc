export const redirects = new Map([
  ['/', '/listen'], ['/listen/', '/listen'], ['/studio', '/listen#studio'],
  ['/enterprise', '/listen#studio'], ['/artist', '/listen#studio'],
  ['/catalogue', '/listen#browse'], ['/discovery', '/listen#search']
]);

export const assets = new Map([
  ['/listen', '/listen/index.html'],
  ...['app.js','style.css','room.js','room-config.js','room-scene.js','sleeve.js']
    .map(name=>['/listen/'+name,'/listen/'+name]),
  ...Array.from({length:10},(_,i)=>['/listen/art/'+i,'/listen/art/'+i+'.jpg']),
  ['/enterprise/app.js','/enterprise/app.js'],
  ['/enterprise/studio.css','/enterprise/studio.css']
]);

const api = new Map([
  ['/listen/state','GET'], ['/listen/audio','GET'], ['/listen/cover','GET'], ['/listen/action','POST'],
  ['/enterprise/state','GET'], ['/enterprise/action','POST'],
  ['/enterprise/login','POST'], ['/enterprise/logout','POST']
]);

export default {
  async fetch(request, env) {
    const {pathname}=new URL(request.url);
    const method=request.method==='HEAD'?'GET':request.method;
    const fail=status=>new Response(null,{status,headers:{'Cache-Control':'no-store'}});
    try {
      if(api.has(pathname)){
        if(method!==api.get(pathname))return fail(405);
        // A separately qualified private backend must authenticate each request.
        return env.PLATFORM ? await env.PLATFORM.fetch(request) : fail(503);
      }
      if(method!=='GET')return fail(405);
      if(redirects.has(pathname))return Response.redirect(new URL(redirects.get(pathname),request.url),302);
      if(!assets.has(pathname))return fail(404);
      const file=assets.get(pathname);
      const result=await env.ASSETS.fetch(new Request(new URL(file,request.url),{method:request.method}));
      if(result.status!==200)return fail(503);
      const headers=new Headers(result.headers);
      headers.set('Content-Security-Policy',"default-src 'self'; media-src 'self' blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
      headers.set('X-Content-Type-Options','nosniff');
      headers.set('Cache-Control','no-store');
      return new Response(result.body,{headers});
    } catch { return fail(503); }
  }
};
