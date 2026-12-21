import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import worker from '../src/demo/worker.js';

const port = Number(process.env.DEMO_PORT ?? 3022);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error('Invalid DEMO_PORT');
const binding = { async fetch(request) {
  const path = new URL(request.url).pathname;
  if (!/^\/[a-z0-9.-]+$/.test(path) || path === '/..' || path === '/.') return new Response(null,{status:404});
  try {
    const data = await readFile(new URL('../.wp020-build/public'+path,import.meta.url));
    return new Response(request.method === 'HEAD' ? null : data);
  } catch {
    return new Response(null,{status:404});
  }
}};
const origin = 'http://127.0.0.1:'+port;
createServer(async (req,res) => {
  try {
    const request = new Request(origin+req.url,{method:req.method,headers:req.headers});
    const response = await worker.fetch(request,{ASSETS:binding});
    res.writeHead(response.status,Object.fromEntries(response.headers));
    res.end(Buffer.from(await response.arrayBuffer()));
  } catch {
    res.writeHead(400,{'X-Robots-Tag':'noindex'});
    res.end();
  }
}).listen(port,'127.0.0.1',()=>console.log(origin+'/'));
