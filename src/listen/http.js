import { shell } from '../platform/shell.js';
import { initialize, setContext, continuity, exportAccount, revision } from './continuity.js';
import {authBudget} from '../platform/limits.js';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { openStorage } from '../admin/storage.js';
import { equal, sessionStore } from '../admin/session.js';
import { listenerPreview, previewRestriction } from '../media/assets.js';
import { editions, fixtureKey } from './fixtures.js';
import { identify, modify, profile } from './library.js';

function project(data, today, territory, policy) {
  const permits=policy?.evaluator?.() ?? policy?.permits.bind(policy);
  const submissions = new Map(data.submissions);
  const keys = new Map(data.keys);
  const releases = new Map(data.releases);
  return editions.flatMap(([, , genre, art], i) => {
    const key = fixtureKey(i);
    const release = releases.get(submissions.get(keys.get(key))?.releaseId);
    if (release?.provenance?.reference !== key || release.provenance.source !== 'synthetic') return [];
    const artist = release.parties.find(p => p.id === release.artistIds[0]).name;
    const tracks = release.tracks.map(({ position, recordingId }) => {
      const recording = release.recordings.find(r => r.id === recordingId);
      const ref = release.media?.find(m => m.recordingId === recordingId);
      const asset = data.assets?.find(a => a.id === ref?.id);
      let state = 'available';
      if (!ref) state = 'incomplete';
      else if (!asset || asset.state !== 'ready' || asset.integrity !== 'verified') state = 'unavailable';
      // Listener previews require WP007 bindings even for legacy staff records.
      else if (!Array.isArray(release.decision?.media) ||
          previewRestriction(asset, release, today, territory) ||
          (permits && !permits(release.id, asset, territory, release.decision.evidenceHash))) state = 'restricted';
      return { position, id: recordingId, title: recording.title, duration: asset?.durationMs ?? recording.durationMs,
        state, version: state === 'available' ? ref.id : null };
    });
    return [{ id: release.id, title: release.title, type: release.type, artist, genre, art, tracks }];
  });
}

const staticFiles = new Map([['/listen', ['index.html', 'text/html']], ['/listen/', ['index.html', 'text/html']],
  ...['room','room-config','room-scene'].map(name=>['/listen/'+name+'.js',[name+'.js','text/javascript']]),
  ['/listen/sleeve.js', ['sleeve.js', 'text/javascript']],
  ['/listen/app.js', ['app.js', 'text/javascript']], ['/listen/style.css', ['style.css', 'text/css']]]);
for (let i = 0; i <= 9; i++) staticFiles.set('/listen/art/' + i, ['art/' + i + '.jpg', 'image/jpeg']);

export function createListener(root, policy, integrated=false, studio) {
  const connect = name => {
    const dir = join(root, name);
    if (!existsSync(join(dir, 'catalog.json'))) throw Error('Missing listener store');
    return openStorage(dir,{reuseCatalog:name==='catalog'});
  };
  const catalog = connect('catalog');

  const admit=authBudget();
  const sessions = sessionStore('mm_listener', '/listen');
  const territory = process.env.MAX_MUSIC_TEST_TERRITORY ?? 'US';
  if (!['US', 'CA', 'GB'].includes(territory)) throw Error('Invalid test territory');

  const library = initialize(connect('library'), catalog.read(data =>
    project(data, new Date().toISOString().slice(0, 10), territory)));
  const epoch = data => data.audit.findLast(e => e.type === 'listener_recovered')?.operation;

  return async function listener(req, res, path) {
    const get = ['GET', 'HEAD'].includes(req.method);
    const reply = (status, value) => {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(value));
    };
    const deny = code => reply(code, { error: 'Request unavailable' });
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    res.setHeader('Content-Security-Policy', "default-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'");
    if (get && staticFiles.has(path)) {
      const [file, mime] = staticFiles.get(path);
      if (integrated && file==='index.html') {
        const read=name=>readFileSync(new URL(name,import.meta.url),'utf8');
        const html=shell(read);
        res.setHeader('Content-Security-Policy', "default-src 'self'; media-src 'self' blob:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'");
        return res.writeHead(200,{'Content-Type':mime}).end(html);
      }
      res.writeHead(200, { 'Content-Type': mime });
      return res.end(readFileSync(new URL(file, import.meta.url)));
    }

    if(get && path==='/listen/cover' && studio){
      const id=new URL(req.url,'http://localhost').searchParams.get('id');
      const image=id && studio(territory,id,undefined,true);
      if(!image)return deny(404);
      res.writeHead(200,{'Content-Type':'image/png','Cache-Control':'no-store','Content-Length':image.length});
      return res.end(req.method==='HEAD'?undefined:image);
    }
    let input;
    if (req.method === 'POST' && path === '/listen/action') {
      if (req.headers['content-type'] !== 'application/json' ||
          ![undefined, 'same-origin'].includes(req.headers['sec-fetch-site'])) return deny(403);
      const chunks = [];
      let length = 0;
      for await (const part of req) {
        if ((length += part.length) > 2048) return deny(413);
        chunks.push(part);
      }
      try { input = JSON.parse(Buffer.concat(chunks)); } catch { return deny(400); }
      if (!input || typeof input.action !== 'string') return deny(400);
    } else if (!get || !['/listen/state', '/listen/audio', ...(policy ? ['/listen/discover'] : [])].includes(path)) return deny(404);

    const { id, active } = sessions.read(req);
    const at = new Date().toISOString();
    const today = at.slice(0, 10);
    const audit = (data, actor, type, detail) => data.audit.push({ actor, at, type, ...detail });
    const action = input?.action;
    if(['trial','premium','subscribe','checkout','payment','charge','purchase','payout','settle'].includes(action)
      || input?.premium || input?.subscription!==undefined)return reply(403,{error:'PAYMENT_DISABLED'});
    if (['create', 'login'].includes(action)) {
      if (active) return deny(409);
      if(!admit(res))return deny(429);
      const user = library(data => {
        const account = identify(data, action, input);
        if (!account || account.status) return;
        audit(data, account.id, 'listener_' + action);
        return { domain: 'listener', id: account.id, epoch:epoch(data), revision:revision(account) };
      });
      if (!user) return deny(401);
      res.setHeader('Set-Cookie', sessions.issue(id, user));
      return reply(200, { ok: true });
    }
    const user = active?.user;
    const account = data => epoch(data) === user.epoch && data.listeners.find(a => a.id === user.id && !a.status);
    const current = user && library.read(data => {
      const record = account(data);
      return record;
    });
    if (user && !current) res.setHeader('Set-Cookie', sessions.end(id));
    if (path === '/listen/audio') {
      let served;
      const result = catalog(data => {
        const log = (type, detail) => audit(data, user ? 'listener:' + user.id : 'anonymous', type, { ...detail, method:req.method });
        const version = new URL(req.url, 'http://localhost').searchParams.get('id');
        if (current && version && studio) {
          const result=studio(territory,version,req.headers.range);
          if(result){
            if(result.audio)log('playback_access',{assetId:version});
            return result;
          }
        }
        if (!current || !version || !project(data, today, territory, policy).some(r => r.tracks.some(t => t.version === version))) {
          log('playback_denied', { reason: current ? 'Unavailable version' : 'No listener session' });
          return { status: current ? 403 : 401 };
        }
        const result=listenerPreview(data, version, user, today, territory, req.headers.range, log);
        if(policy && result.audio) served=data.assets.find(a=>a.id===version);
        return result;
      });
      if (!result.audio) {
        if (result.headers) for (const [key, value] of Object.entries(result.headers)) res.setHeader(key, value);
        return deny(result.status);
      }
      if(served) policy.delivery(served,result.audio,req.method,user.id,user.consent);
      res.writeHead(result.status, { ...result.headers, 'Content-Type': 'audio/wav', 'Content-Length': result.audio.length });
      return res.end(req.method === 'HEAD' ? undefined : result.audio);
    }
    // Use audited GET deliveries, not client-supplied positions or HEAD probes.
    const recent = [], chart = [];
    const releases = catalog.read(data => {
      const visible = project(data, today, territory, policy);
      if(studio)visible.push(...studio(territory));
      if (current && get && path==='/listen/state') {
        const tracks = visible.flatMap(r => r.tracks);
        // Rank eligible recordings by distinct local listeners, not byte requests.
        const listeners=new Map();
        for(const e of data.audit){
          if(e.type!=='playback_access'||e.method!=='GET')continue;
          if(!listeners.has(e.assetId))listeners.set(e.assetId,new Set());
          listeners.get(e.assetId).add(e.actor);
        }
        chart.push(...tracks.filter(t=>t.version && listeners.has(t.version))
          .sort((a,b)=>listeners.get(b.version).size-listeners.get(a.version).size)
          .slice(0,10).map(t=>t.id));
        for (let i=data.audit.length-1; i>=0 && recent.length<10; i--) {
          const event = data.audit[i];
          if (event.type !== 'playback_access' || event.method !== 'GET' || event.actor !== 'listener:'+user.id) continue;
          const match = tracks.find(t => t.version && t.version === event.assetId);
          if (match && !recent.includes(match.id)) recent.push(match.id);
        }
      }
      return visible;
    });
    if (path==='/listen/discover') {
      const params=new URL(req.url,'http://localhost').searchParams;
      try { return reply(200,policy.discovery(releases,params.get('q')??'',Number(params.get('offset')??0))); }
      catch(error) { if(error.status===422)return deny(422);throw error; }
    }
    if (get) {
      if (current) user.revision = revision(current);
      return reply(200, { releases, recent, chart, listener: current ? profile(current) : null,
        csrf: current ? active.csrf : undefined, revision:current ? user.revision : undefined,
        context:current ? continuity(current, releases) : undefined,
        ...(policy ? {usageConsent:Boolean(current && user.consent)} : {}) });
    }
    if (!current) return deny(401);
    if (!equal(req.headers['x-listener-csrf'], active.csrf)) return deny(403);
    if (policy && action==='usage-consent') {
      if(typeof input.enabled!=='boolean')return deny(422);
      user.consent=input.enabled;return reply(200,{ok:true});
    }
    if (action === 'logout') {
      res.setHeader('Set-Cookie', sessions.end(id));
      library(data => audit(data, user.id, 'listener_logout'));
      return reply(200, { ok: true });
    }
    if (action === 'export') return reply(200, exportAccount(current));
    const updated = library(data => {
      const owner = account(data);
      if (!owner || (input.revision ?? (policy ? undefined : user.revision)) !== revision(owner)) return { conflict:true };
      if (action === 'deactivate' || action === 'requestDeletion') {
        owner.status = action === 'deactivate' ? 'deactivated' : 'deletion_requested';
        audit(data, user.id, 'listener_' + owner.status);
        return { closed:true };
      }
      if (action === 'context' ? !setContext(owner, input, releases) : !modify(owner, input, releases)) return;
      // Preserve withdrawn references for historic playlists, never as grants.
      if(studio)for(const r of releases){
        const refs=data.references;
        if(!refs.releases.includes(r.id))refs.releases.push(r.id);
        for(const t of r.tracks)if(!refs.tracks.includes(t.id))refs.tracks.push(t.id);
      }
      owner.changes = (owner.changes ?? 0) + 1;
      audit(data, user.id, 'library_' + action);
      return { profile:profile(owner), revision:revision(owner) };
    });
    if (!updated) return deny(400);
    if (updated.conflict) return deny(409);
    if (updated.closed) {
      res.setHeader('Set-Cookie', sessions.end(id));
      return reply(200, { ok:true });
    }
    user.revision = updated.revision;
    res.setHeader('X-Listener-Revision', user.revision);
    return reply(200, updated.profile);
  };
}
