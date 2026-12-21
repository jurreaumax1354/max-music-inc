import { canApprove } from '../media/versions.js';
import { register, eligibility, playback } from '../media/assets.js';
import { maxBytes } from '../media/wave.js';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { openStorage } from './storage.js';
import { roles, permits, changeStaff, authenticate } from './staff.js';
import { approved, pending, outcomes, status, changeRelease } from '../catalog/rights.js';
import { equal, sessionStore } from './session.js';
import { createIngestionStore } from '../catalog/ingestion.js';

const sample = {
  submissionKey: 'fixture-001',
  provenance: { source: 'synthetic', reference: 'Local fixture' },
  parties: [{ id: 'artist', name: 'Example Studio Artist' }],
  rightsHolders: [{ id: 'holder', name: 'Synthetic holder' }],
  release: { rightsHolderIds: ['holder'], title: 'Test Signals', type: 'single', artistIds: ['artist'] },
  tracks: [{ position: 1, title: 'Signal One', artistIds: ['artist'], durationMs: 120000, explicit: false, language: 'en' }],
};

const escape = (text) => String(text).replace(/[&<>"']/g, (char) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[char]);
const pretty = (value) => escape(JSON.stringify(value, null, 2));
const code = (value) => '<code>' + escape(value) + '</code>';

function page(title, body) {
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escape(title)} · MAX MUSIC INC.</title>
<style>
body{margin:0;background:#eff1f5;color:#182032;font:16px/1.5 system-ui,sans-serif}main{max-width:67rem;margin:auto;padding:2rem 1rem}h1,h2{line-height:1.15}h2{font-size:1.35rem}section,article{background:white;border:1px solid #cbd3e2;border-radius:.6rem;padding:1rem;margin:1rem 0}section article{background:#f8f9fd}label{display:block;font-weight:650}textarea,input{display:block;width:100%;max-width:100%;box-sizing:border-box;margin:.45rem 0 1rem;padding:.6rem;border:1px solid #768399;border-radius:.3rem}textarea,pre{font-family:ui-monospace,monospace}pre{overflow:auto;padding:.75rem;background:#edf0f7}button{background:#283891;border:0;border-radius:.35rem;padding:.6rem 1rem;color:white;font:inherit;cursor:pointer}a{color:#253783}code{overflow-wrap:anywhere}summary{cursor:pointer}header p{color:#47546c}
</style><main><header><strong>MAX MUSIC INC. / STAFF</strong><h1>${escape(title)}</h1><p>Local sandbox · Synthetic metadata only</p></header>${body}</main></html>`;
}

function html(response, status, title, body, head = false, extra = {}) {
  response.writeHead(status, {
    'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer',
    'Content-Security-Policy': "default-src 'none'; media-src 'self'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
    ...extra,
  });
  response.end(head ? undefined : page(title, body));
}

async function readForm(request, upload, versioned) {
  if (upload) {
    const type = request.headers['content-type'] ?? '';
    if (!/^multipart\/form-data;\s*boundary=[a-zA-Z0-9_-]{1,80}$/i.test(type)) return { status: 415 };
    const length = Number(request.headers['content-length']);
    if (!Number.isSafeInteger(length) || length > maxBytes + 4096) return { status: 413 };
    const body = Buffer.alloc(length);
    let offset = 0;
    for await (const chunk of request) offset += chunk.copy(body, offset);
    // Bound part count before invoking the multipart decoder.
    const boundary = Buffer.from('--' + type.slice(type.indexOf('=') + 1));
    let cursor = 0;
    for (let count = 0; (cursor = body.indexOf(boundary, cursor)) !== -1; count++) {
      if (count >= (versioned ? 9 : 6)) return { status: 400 };
      cursor += boundary.length;
    }
    try {
      const fields = await new Response(body, { headers: { 'Content-Type': type } }).formData();
      const form = new Map(fields);
      const names = ['csrf', 'release', 'recording', 'synthetic'];
      if (versioned) names.push('version', 'revision', 'reason');
      if (form.size !== [...fields].length || form.size !== names.length + 1 ||
          !names.every(k => typeof form.get(k) === 'string')) return { status: 400 };
      const audio = form.get('audio');
      form.set('audio', { name: audio.name, bytes: Buffer.from(await audio.arrayBuffer()) });
      return { form };
    } catch { return { status: 400 }; }
  }
  if (request.headers['content-type']?.split(';')[0].trim() !== 'application/x-www-form-urlencoded') return { status: 415 };
  const chunks = [];
  let size = 0;
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > 65536) {
      request.resume();
      return { status: 413 };
    }
    chunks.push(chunk);
  }
  return { form: new URLSearchParams(Buffer.concat(chunks).toString('utf8')) };
}

function versionPanel(asset, release, user, csrf) {
  const current = release?.media?.some(m => m.id === asset.id);
  const label = `<p><strong>${current ? 'Current' : 'Historical'} version</strong> ${code(asset.id)}
    <br>SHA-256 ${code(asset.sha256)}</p>`;
  if (!release || !permits(user, 'replace')) return label;
  const fields = `<input type="hidden" name="release" value="${release.id}">
    <input type="hidden" name="recording" value="${asset.recordingId}">
    <input type="hidden" name="version" value="${asset.id}">
    <input type="hidden" name="revision" value="${release.revision}">
    <label>Reason<input name="reason" required maxlength="200"></label>`;
  const upload = (action, title) => `<details><summary>${title}</summary>
    <form action="/admin/${action}" method="post" enctype="multipart/form-data">
    <input type="hidden" name="csrf" value="${csrf}">${fields}
    <label>PCM16 WAV<input type="file" name="audio" accept=".wav" required></label>
    <label><input style="display:inline;width:auto" type="checkbox" name="synthetic" value="yes" required> Synthetic audio only</label>
    <button>${title}</button></form></details>`;
  return label + `<p>Changing the current version resets the entire release for review.
    Restoring different bytes creates a new current version.</p>` +
    (current ? upload('replace', 'Replace with new version') :
      `<details><summary>Roll back to this version</summary>${form('rollback', csrf, fields, 'Roll back and reset review')}</details>`) +
    upload('restore', 'Restore from backup');
}

function mediaPanel(data, user, csrf, today, territory) {
  const uploads = permits(user, 'upload') ? data.releases.map(([id, release]) => {
    const available = release.recordings.filter(r => !data.assets?.some(a => a.recordingId === r.id));
    if (!available.length || [pending, approved].includes(status(release, today))) return '';
    return `<details><summary>Attach synthetic WAV · ${escape(release.title)}</summary>
      <form action="/admin/upload" method="post" enctype="multipart/form-data">
      <input type="hidden" name="csrf" value="${csrf}"><input type="hidden" name="release" value="${id}">
      <label>Recording <select name="recording">${available.map(r => `<option value="${r.id}">${escape(r.title)} · ${r.id}</option>`).join('')}</select></label>
      <label>PCM16 WAV · 1 MiB / 30 seconds maximum<input type="file" name="audio" accept=".wav" required></label>
      <label><input style="display:inline;width:auto" type="checkbox" name="synthetic" value="yes" required> I generated this synthetic test clip.</label>
      <button>Validate and register</button></form></details>`;
  }).join('') : '';
  const inventory = (data.assets ?? []).map(asset => {
    const release = data.releases.find(([id]) => id === asset.releaseId)?.[1];
    const reason = eligibility(asset, release, user, today, territory);
    const history = data.audit.filter(e => (e.assetId === asset.id || e.previousId === asset.id) && !e.type.startsWith('playback'));
    return `<article><h3>${escape(asset.filename)} · ${escape(release?.title)}</h3>
      <p>${escape(asset.state)} · Integrity: ${escape(asset.integrity)} · PCM16 WAV · ${asset.sampleRate} Hz · ${asset.channels} ch · ${(asset.durationMs / 1000).toFixed(2)} s</p>
      <p>Recording ${code(asset.recordingId)}</p>
      ${versionPanel(asset, release, user, csrf)}
      ${reason ? '<p>Playback blocked: ' + escape(reason) + '</p>' :
        `<audio controls preload="none" src="/admin/play?id=${asset.id}"></audio>`}
      <details><summary>Asset details &amp; processing history</summary><pre>${pretty({ asset, history })}</pre></details></article>`;
  }).join('');
  return `<section id="media"><h2>Media inventory</h2><p>Staff preview · ${escape(territory)} · Distribution blocked</p>
    ${uploads}${inventory || '<p>No registered clips.</p>'}</section>`;
}

function dashboard(store, csrf, user, data, today, territory) {
  const releases = store.releases().map((release) => `<article><h3>${escape(release.title)}</h3>
<p>${escape(release.type)} · ${escape(release.state)} · Rights: ${escape(status(release, today))} · Distribution blocked</p>
<ol>${release.tracks.map(({ recordingId }) => '<li>' + escape(release.recordings.find(({ id }) => id === recordingId).title) + '</li>').join('')}</ol>
<details><summary>Catalog metadata and relationships</summary><pre>${pretty(release)}</pre></details>
${reviewPanel(release, user, csrf, today)}</article>`);
  const submissions = store.submissions().map((record) => `<article id="submission-${escape(record.id)}"><h3>Submission ${code(record.id)}</h3>
<p><strong>${escape(record.state)}</strong> · ${record.validation.passed ? 'Metadata validated' : 'Metadata failed'} · Human review required</p>
${record.releaseId ? '<p>Catalog release: ' + code(record.releaseId) + '</p>' : ''}
${record.validation.errors.length ? '<ul aria-label="Validation errors">' + record.validation.errors.map(({ path, code: reason }) =>
  '<li>' + code(path) + ': ' + escape(reason.replaceAll('_', ' ')) + '</li>').join('') + '</ul>' : ''}
<details><summary>Processing history</summary><ol>${record.history.map(({ at, type, ...detail }) => {
    const change = type === 'state_changed' ? `: ${detail.previous} → ${detail.state}` : '';
    const reason = detail.reason ? `: ${detail.reason.replaceAll('_', ' ')}` : '';
    return '<li>' + escape(at + ' · ' + type.replaceAll('_', ' ') + change + reason) + '</li>';
  }).join('')}</ol></details></article>`);
  const identities = ['Administrator', 'Auditor'].includes(user.role);
  return `<p>Signed in as <strong>${escape(user.name)}</strong> · ${user.role}${user.bootstrap ? ' + legacy ingestion' : ''}</p>
<nav><a href="#media">Media</a> · <a href="#reviews">Rights queue</a> · <a href="#history">Ingestion</a> ${identities ? '· <a href="#audit">Staff & audit</a>' : ''}</nav>
${form('logout', csrf, '', 'Sign out')}
${mediaPanel(data, user, csrf, today, territory)}
${permits(user, 'ingest') ? `<section><h2>Submit metadata</h2>
<p>Use the sample JSON or replace it with synthetic metadata. Use a new submission key for a corrected attempt.</p>
<form method="post" action="/admin/ingest"><input type="hidden" name="csrf" value="${csrf}">
<label for="metadata">Metadata JSON</label><textarea id="metadata" name="metadata" rows="13" required>${pretty(sample)}</textarea>
<button type="submit">Validate submission</button></form></section>` : ''}
<section id="history"><h2>Ingestion submissions</h2>${submissions.join('') || '<p>No submissions yet.</p>'}</section>
<section id="reviews"><h2>Catalog releases &amp; rights queue</h2>${releases.join('') || '<p>No catalog releases yet.</p>'}</section>
${identities ? staffPanel(data, csrf, user) : ''}`;
}

function form(action, csrf, fields, label) {
  return `<form method="post" action="/admin/${action}"><input type="hidden" name="csrf" value="${csrf}">
    ${fields}<button type="submit">${label}</button></form>`;
}

function options(name, values) {
  return `<select name="${name}">${values.map(v => `<option>${v}</option>`).join('')}</select>`;
}

function staffPanel(data, csrf, user) {
  return `<section id="audit"><h2>Staff &amp; audit</h2>
    <ul>${data.staff.map(u => `<li>${escape(u.name)} · ${escape(u.role)}</li>`).join('')}</ul>
    ${permits(user, 'staff') ? form('staff', csrf, `
      <label>Synthetic staff ID<input name="name" required pattern="[a-z][a-z0-9-]{2,31}"></label>
      <label>Role ${options('role', [...roles, 'disabled'])}</label>
      <label>Password (new identities only, 16–128 characters)<input type="password" name="password" autocomplete="new-password"></label>`,
    'Create or change role') : ''}
    <details><summary>Activity history</summary><pre>${pretty(data.audit)}</pre></details></section>`;
}

function reviewPanel(release, user, csrf, today) {
  const current = status(release, today);
  const target = `<input type="hidden" name="id" value="${release.id}"><input type="hidden" name="revision" value="${release.revision ?? 0}">`;
  let panel = '<p>Synthetic review only. No legal authorization.</p>';
  if (release.evidence) panel += `<details open><summary>Evidence and decision</summary><pre>${pretty({
    submittedBy: release.submittedBy, evidence: release.evidence, decision: release.decision,
  })}</pre></details>`;
  if ([pending, approved].includes(current)) {
    if (permits(user, 'decide')) panel += form('decide', csrf, target + `
      <label>Decision ${options('decision', current === approved ? ['REVOKED'] : [...outcomes].reverse())}</label>
      <label>Reason or evidence questions<input name="rationale" required maxlength="500"></label>`, 'Record decision');
  } else if (permits(user, 'review')) {
    panel += form('edit', csrf, target + `<label>Release title<input name="title" value="${escape(release.title)}" required></label>`, 'Update title');
    panel += form('review', csrf, target + `
      <h4>Submit rights evidence</h4><p>Use synthetic references such as syn-123. Missing evidence blocks approval.</p>
      <label>Composition claim<input name="composition"></label><label>Master claim<input name="master"></label>
      <label>License document<input name="document"></label>
      <label>Territory ${options('territory', ['US', 'CA', 'GB'])}</label>
      <label>Usage ${options('usage', ['stream', 'preview'])}</label>
      <label>Effective UTC<input type="date" name="from"></label>
      <label>Expires UTC (exclusive)<input type="date" name="until"></label>`, 'Submit for review');
  }
  return panel;
}


const redirect = (location = '/admin', cookie) => ({ location, cookie });
const failure = (status, title) => ({ status, title, body: '<a href="/admin">Return to dashboard</a>' });

function processAction(data, action, fields, user, audit, today) {
  if (!permits(user, action)) {
    audit('denied', { action });
    return failure(403, 'Role does not permit this action');
  }
  if (['upload', 'replace', 'restore', 'rollback'].includes(action)) {
    return register(data, fields, user.name, today, audit, action);
  }
  if (action === 'staff') {
    const error = changeStaff(data, fields, user.name);
    if (error) return failure(400, error);
    audit('staff_changed', { name: fields.get('name'), role: fields.get('role') });
    return redirect('/admin#audit');
  }
  if (action === 'ingest') {
    let input;
    try { input = JSON.parse(fields.get('metadata') ?? ''); } catch {
      return failure(400, 'Invalid JSON');
    }
    const store = createIngestionStore(data, user.name);
    const result = store.submit(input);
    if (result.kind === 'capacity') return failure(503, 'Local capacity reached');
    audit(result.kind, { submissionId: result.id });
    if (result.kind === 'duplicate') return {
      status: 409, title: 'Duplicate submission',
      body: `<a href="/admin#submission-${result.id}">Inspect original submission</a>`,
    };
    Object.assign(data, store.snapshot());
    if (result.kind === 'accepted') data.releases.at(-1)[1].createdBy = user.name;
    return redirect('/admin#submission-' + result.id);
  }
  const release = data.releases.find(([id]) => id === fields.get('id'))?.[1];
  if (!release) return failure(404, 'Release not found');
  if (action === 'decide' && fields.get('decision') === approved && !canApprove(data, release)) {
    audit('approval_denied', { releaseId: release.id, reason: 'media_integrity' });
    return failure(409, 'Reviewed media is missing, altered or quarantined');
  }
  const error = changeRelease(release, action, fields, user.name, today);
  if (error) return failure(409, error);
  audit(action, {
    releaseId: release.id, title: release.title, revision: release.revision,
    state: release.rightsStatus, evidence: release.evidence, decision: release.decision,
  });
  return redirect('/admin#reviews');
}

export function createCatalogAdmin(accessKey) {
  if (typeof accessKey !== 'string' || accessKey.length < 32) return undefined;
  const directory = process.env.MAX_MUSIC_DATA_DIR || (process.env.NODE_ENV === 'test'
    ? join(tmpdir(), 'max-test-' + randomUUID()) : join(homedir(), '.max-music-local'));
  let transaction;
  try { transaction = openStorage(directory); } catch {
    throw new Error('Catalog storage unavailable. Check private directory and restore a verified snapshot.');
  }
  const territory = process.env.MAX_MUSIC_TEST_TERRITORY ?? 'US';
  if (!['US', 'CA', 'GB'].includes(territory)) throw new Error('Invalid test territory');
  const sessions = sessionStore('mm_catalog_session', '/admin');
  let uploading = false;
  const login = (response, head) => html(response, 401, 'Staff sign in',
    `<section><form method="post" action="/admin/login">
    <label>Staff ID<input name="name" value="local-operator" required autocomplete="username"></label>
    <label>Password or operator key<input name="key" type="password" required autocomplete="current-password"></label>
    <button type="submit">Sign in</button></form></section>`, head);

  return async (request, response, path) => {
    const head = request.method === 'HEAD';
    const view = path === '/admin' || path === '/admin/play';
    const action = path.slice('/admin/'.length);
    if (view ? !(head || request.method === 'GET') : request.method !== 'POST') {
      return html(response, 405, 'Method not allowed', '', head, { Allow: view ? 'GET, HEAD' : 'POST' });
    }
    if (!view && !['same-origin', 'none', undefined].includes(request.headers['sec-fetch-site'])) {
      return html(response, 403, 'Request denied', '');
    }
    const { id: cookie, active } = sessions.read(request);
    if (!active && action !== 'login') {
      if (action === 'play') transaction(data => data.audit.push({
        at: new Date().toISOString(), actor: 'anonymous', type: 'playback_denied', reason: 'No active session',
      }));
      return login(response, head);
    }
    const upload = ['upload', 'replace', 'restore'].includes(action);
    if (upload && uploading) return html(response, 429, 'Upload in progress', '');
    if (upload) uploading = true;
    let parsed;
    try { parsed = view ? {} : await readForm(request, upload, action !== 'upload'); }
    finally { if (upload) uploading = false; }
    const { status: error, form: fields } = parsed;
    if (error) return html(response, error, error === 413 ? 'File or form too large' : 'Form not accepted', '');
    if (fields && new Set(fields.keys()).size !== fields.size) return html(response, 400, 'Ambiguous fields', '');
    if (active && !sessions.valid(cookie, active)) return login(response, head);
    if (!view && action !== 'login' && !equal(fields.get('csrf'), active.csrf)) return html(response, 403, 'Request denied', '');

    const result = transaction(data => {
      const today = new Date().toISOString().slice(0, 10);
      const user = action === 'login' ? authenticate(data, fields, accessKey) : active.user;
      if (!user || (!user.bootstrap && !data.staff.some(u =>
        u.name === user.name && u.version === user.version && u.role === user.role))) {
        if (action === 'play') data.audit.push({
          at: new Date().toISOString(), actor: user.name, type: 'playback_denied', reason: 'Staff session invalidated',
        });
        return null;
      }
      const audit = (type, detail = {}) => data.audit.push({
        at: new Date().toISOString(), actor: user.name, role: user.role, type, ...detail,
      });
      if (action === 'login') {
        audit('login');
        return { user };
      }
      if (action === 'logout') {
        audit('logout');
        return redirect('/admin', sessions.end(cookie));
      }
      for (const [releaseId, release] of data.releases) {
        if (release.rightsStatus === approved && status(release, today) === 'EXPIRED') {
          release.rightsStatus = 'EXPIRED';
          release.revision++;
          audit('expiration_observed', { releaseId, revision: release.revision });
        }
      }
      if (action === 'play') {
        const query = new URLSearchParams(request.url.slice(path.length + 1));
        return playback(data, query.size === 1 ? query.get('id') : null,
          user, today, territory, request.headers.range, audit);
      }
      if (view) {
        audit('dashboard_viewed');
        return { status: 200, title: 'Catalog administration',
          body: dashboard(createIngestionStore(data), active.csrf, user, data, today, territory) };
      }
      return processAction(data, action, fields, user, audit, today);
    });
    if (!result) return login(response, head);
    if (result.user) {
      result.cookie = sessions.issue(cookie, result.user);
      result.location = '/admin';
    }
    if (result.location) {
      if (result.cookie) response.setHeader('Set-Cookie', result.cookie);
      return response.writeHead(303, { Location: result.location, 'Cache-Control': 'no-store' }).end();
    }
    if (result.audio) {
      response.writeHead(result.status, {
        ...result.headers, 'Content-Type': 'audio/wav', 'Content-Length': result.audio.length,
        'Cache-Control': 'private, no-store', 'Cross-Origin-Resource-Policy': 'same-origin',
        'X-Content-Type-Options': 'nosniff',
      });
      return response.end(head ? undefined : result.audio);
    }
    html(response, result.status, result.title, result.body ?? '<a href="/admin#media">Return to media</a>', head, result.headers);
  };
}
