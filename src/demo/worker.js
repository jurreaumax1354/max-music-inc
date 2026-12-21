const pages = ['/', '/listen', '/studio', '/workflow', '/production', '/interactive', '/industry', '/about', '/feedback'];
const assets = new Map([
  ...pages.map(path => [path, ['index.html', 'text/html; charset=utf-8']]),
  ['/assets/demo.css', ['demo.css', 'text/css; charset=utf-8']],
  ['/assets/demo.js', ['demo.js', 'text/javascript; charset=utf-8']],
  ['/assets/sleeve.js', ['sleeve.js', 'text/javascript; charset=utf-8']],
  ['/assets/catalog.json', ['catalog.json', 'application/json; charset=utf-8']],
  ...[0, 1, 2].map(i => ['/assets/cover-'+i+'.svg', ['cover-'+i+'.svg', 'image/svg+xml']]),
]);
const policy = {
  'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; object-src 'none'",
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'X-Robots-Tag': 'noindex, nofollow, noarchive',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Cache-Control': 'no-store',
};

export default {
  async fetch(request, env) {
    const head = request.method === 'HEAD';
    const send = (status, body, headers={}) => new Response(head ? null : body, {
      status, headers:{...policy,'Content-Type':'text/plain; charset=utf-8',...headers},
    });
    try {
      if (!head && request.method !== 'GET') return send(405, 'Method not allowed', { Allow: 'GET, HEAD' });
      const url = new URL(request.url);
      const asset = assets.get(url.pathname);
      if (!asset) return send(404, 'Demonstration route not found');
      // Forward only the selected path and method. No visitor headers, query or body.
      const response = await env.ASSETS.fetch(new Request(new URL('/'+asset[0],url.origin), {method:request.method}));
      if (response.status !== 200) return send(503,'Demonstration asset unavailable');
      return send(200,response.body,{'Content-Type':asset[1]});
    } catch {
      return send(503,'Demonstration asset unavailable');
    }
  },
};
