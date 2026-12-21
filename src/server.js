import { createListener } from './listen/http.js';
import { createServer } from 'node:http';
import { createCatalogAdmin } from './admin/catalog.js';

const environment = process.env.NODE_ENV ?? 'development';
if (!['development', 'test'].includes(environment)) {
  throw new Error('This foundation only supports development and test.');
}

const port = process.env.PORT ?? '3000';
if (!/^\d{1,5}$/.test(port) || Number(port) > 65535) {
  throw new Error('PORT must be an integer between 0 and 65535.');
}

const admin = createCatalogAdmin(process.env.MAX_MUSIC_ADMIN_KEY);

const listener = process.env.MAX_MUSIC_LISTENER_DIR && createListener(process.env.MAX_MUSIC_LISTENER_DIR);

const server = createServer((request, response) => {
  const path = request.url?.split('?')[0];
  if (listener && (path === '/listen' || path.startsWith('/listen/'))) {
    void listener(request, response, path).catch(() => {
      if (!response.headersSent) response.writeHead(503).end('Listener service unavailable');
    });
    return;
  }
  if (admin && ['/admin', '/admin/login', '/admin/ingest', '/admin/logout', '/admin/staff',
    '/admin/edit', '/admin/review', '/admin/decide', '/admin/upload', '/admin/replace', '/admin/restore', '/admin/rollback', '/admin/play'].includes(path)) {
    void admin(request, response, path).catch(() => {
      if (!response.headersSent && !response.destroyed) {
        response.writeHead(500, { 'Cache-Control': 'no-store' }).end('Local request failed');
      }
    });
    return;
  }
  const known = path === '/' || path === '/healthz' || path === '/readyz';
  let status = 200;
  let body;

  if (!known) {
    status = 404;
    body = { error: 'not_found' };
  } else if (request.method !== 'GET' && request.method !== 'HEAD') {
    status = 405;
    body = { error: 'method_not_allowed' };
    response.setHeader('Allow', 'GET, HEAD');
  } else if (path === '/healthz') {
    body = { status: 'ok' };
  } else if (path === '/readyz') {
    body = { status: 'ready', scope: 'local' };
  } else {
    body = { service: 'max-music-inc', environment, scope: 'local' };
  }

  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  response.end(request.method === 'HEAD' ? undefined : JSON.stringify(body));
});

server.listen(Number(port), '127.0.0.1', () => {
  console.log(JSON.stringify({
    event: 'listening',
    service: 'max-music-inc',
    environment,
    port: server.address().port,
  }));
});

function shutdown() {
  const timeout = setTimeout(() => process.exit(1), 5_000);
  timeout.unref();
  server.close((error) => {
    clearTimeout(timeout);
    if (error) process.exitCode = 1;
  });
}

process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);
