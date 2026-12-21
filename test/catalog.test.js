import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { createInterface } from 'node:readline';
import { test } from 'node:test';
import { createIngestionStore } from '../src/catalog/ingestion.js';

function fixture(overrides = {}) {
  return {
    submissionKey: 'synthetic-001',
    provenance: { source: 'synthetic', reference: 'WP004 generated fixture' },
    parties: [{ id: 'artist', name: 'Example Singer' }, { id: 'credit', name: 'Example Producer' }],
    labels: [{ id: 'label', name: 'Example Label' }],
    rightsHolders: [{ id: 'holder', name: 'Example Rights Reference' }],
    release: { title: '<script>demo</script>', type: 'ep', artistIds: ['artist'], labelId: 'label', rightsHolderIds: ['holder'], upc: '012345678905' },
    tracks: [
      { position: 2, title: 'Second', artistIds: ['artist'], contributors: [{ partyId: 'credit', role: 'producer' }], durationMs: 123000, language: 'en-GB', explicit: false, isrc: 'ZZAAA2600001' },
      { position: 1, title: 'First', artistIds: ['artist'] },
    ],
    ...overrides,
  };
}

test('links ordered tracks and recordings, keeps optional data distinct and withholds distribution', () => {
  const store = createIngestionStore();
  const result = store.submit(fixture());
  assert.equal(result.kind, 'accepted');
  const submission = store.submission(result.id);
  const release = store.release(submission.releaseId);
  assert.deepEqual(submission.validation, { passed: true, errors: [] });
  assert.equal(release.state, 'restricted');
  assert.equal(release.rightsStatus, 'unverified');
  assert.equal(release.distributionReady, false);
  assert.equal(release.labels.find(({ id }) => id === release.labelId).name, 'Example Label');
  assert.equal(release.rightsHolders.find(({ id }) => id === release.rightsHolderIds[0]).name, 'Example Rights Reference');
  const ordered = release.tracks.map(({ recordingId }) => release.recordings.find(({ id }) => id === recordingId));
  assert.deepEqual(ordered.map(({ title, explicit }) => [title, explicit]), [['First', undefined], ['Second', false]]);
  assert.equal(ordered[1].contributors[0].partyId, 'credit');
  assert.equal(ordered[1].durationMs, 123000);
  assert.deepEqual(submission.history.filter(({ type }) => type === 'state_changed').map(({ state }) => state),
    ['submitted', 'validated', 'restricted']);
  assert.deepEqual(submission.history.map(({ type }) => type), [
    'submission_received', 'state_changed', 'validation_started', 'validation_completed',
    'state_changed', 'catalog_created', 'state_changed', 'human_review_required',
  ]);
});

test('records incomplete and invalid submissions without creating a release or retaining raw input', () => {
  const store = createIngestionStore();
  const incomplete = store.submit({ submissionKey: 'incomplete' });
  assert.equal(incomplete.kind, 'rejected');
  const missing = store.submission(incomplete.id);
  assert(missing.validation.errors.some(({ path, code }) => path === 'release.title' && code === 'required'));
  assert.equal(missing.needsReview, true);
  const invalid = fixture();
  invalid.provenance.source = 'commercial';
  invalid.release.title = '';
  invalid.release.upc = 'secret-test-value';
  invalid.release.distributionReady = true;
  invalid.tracks[0].position = 1;
  invalid.tracks[0].artistIds = ['missing'];
  invalid.tracks[0].contributors[0].partyId = 'missing';
  invalid.tracks[0].durationMs = -1;
  invalid.tracks[0].explicit = 'no';
  invalid.tracks[0].language = 'bad language';
  invalid.tracks[0].isrc = 'invalid';
  const result = store.submit(invalid);
  assert.equal(result.kind, 'rejected');
  const rejected = store.submission(result.id);
  assert.equal(rejected.state, 'rejected');
  assert.deepEqual(new Set(rejected.validation.errors.map(({ path }) => path)), new Set([
    'provenance.source', 'release', 'release.title', 'release.upc', 'tracks[0].artistIds[0]',
    'tracks[0].contributors[0].partyId', 'tracks[0].durationMs', 'tracks[0].explicit',
    'tracks[0].language', 'tracks[0].isrc', 'tracks[1].position',
  ]));
  assert(rejected.history.some(({ type }) => type === 'validation_failed'));
  assert(!JSON.stringify(rejected).includes('secret-test-value'));
  assert.deepEqual(store.releases(), []);
});

test('an existing submission key always refers to the original outcome', () => {
  const store = createIngestionStore();
  const first = store.submit(fixture());
  const original = store.submission(first.id);
  assert.deepEqual(store.submit(fixture()), { kind: 'duplicate', id: first.id });
  assert.deepEqual(store.submit({ submissionKey: ' synthetic-001 ' }), { kind: 'duplicate', id: first.id });
  const rejected = store.submit({ submissionKey: 'retry' });
  assert.deepEqual(store.submit(fixture({ submissionKey: 'retry' })), { kind: 'duplicate', id: rejected.id });
  assert.deepEqual(store.submission(first.id), original);
  assert.equal(store.releases().length, 1);
});

test('staff routes require local login and form token and render protected results safely', { timeout: 10_000 }, async (t) => {
  const key = randomBytes(32).toString('hex');
  const child = spawn(process.execPath, ['src/server.js'], {
    env: { ...process.env, NODE_ENV: 'test', PORT: '0', MAX_MUSIC_ADMIN_KEY: key },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  const done = once(child, 'close');
  const lines = createInterface({ input: child.stdout });
  t.after(async () => { lines.close(); child.kill('SIGTERM'); await done; });
  const [line] = await Promise.race([once(lines, 'line'), done.then(() => { throw new Error('Server exited before listening'); })]);
  const { port } = JSON.parse(line);
  const base = `http://127.0.0.1:${port}`;
  const get = (path, cookie) => fetch(base + path, { headers: cookie ? { Cookie: cookie } : {} });
  const post = (path, fields, headers = {}) => fetch(base + path, {
    method: 'POST', body: new URLSearchParams(fields), redirect: 'manual', headers,
  });
  assert.equal((await get('/admin')).status, 401);
  assert.equal((await post('/admin/login', { key: 'wrong' })).status, 401);
  assert.equal((await post('/admin/ingest', { metadata: '{}' })).status, 401);
  assert.equal((await get('/catalog')).status, 404);
  assert.equal((await get('/playback')).status, 404);
  const login = await post('/admin/login', { key });
  assert.equal(login.status, 303);
  assert.match(login.headers.get('set-cookie'), /HttpOnly; SameSite=Strict; Path=\/admin/);
  const Cookie = login.headers.get('set-cookie').split(';')[0];
  const dashboard = await get('/admin', Cookie);
  assert.match(dashboard.headers.get('content-security-policy'), /default-src 'none'/);
  const csrf = (await dashboard.text()).match(/name="csrf" value="([a-f0-9]+)"/)[1];
  const fields = { csrf, metadata: JSON.stringify(fixture()) };
  assert.equal((await post('/admin/ingest', { ...fields, csrf: 'wrong' }, { Cookie })).status, 403);
  assert.equal((await post('/admin/ingest', fields, { Cookie, 'Sec-Fetch-Site': 'cross-site' })).status, 403);
  assert.equal((await post('/admin/ingest', { csrf, metadata: 'x'.repeat(65537) }, { Cookie })).status, 413);
  assert.equal((await post('/admin/ingest', { csrf, metadata: '{' }, { Cookie })).status, 400);
  const accepted = await post('/admin/ingest', fields, { Cookie });
  assert.equal(accepted.status, 303);
  const anchor = accepted.headers.get('location');
  assert.match(anchor, /^\/admin#submission-[\da-f-]+$/);
  const duplicate = await post('/admin/ingest', fields, { Cookie });
  assert.equal(duplicate.status, 409);
  assert((await duplicate.text()).includes(anchor));
  assert.equal((await post('/admin/ingest', { csrf, metadata: '{"submissionKey":"missing"}' }, { Cookie })).status, 303);
  const rendered = await (await get('/admin', Cookie)).text();
  for (const value of ['&lt;script&gt;demo&lt;/script&gt;', 'Distribution blocked', 'Human review required', 'Processing history', 'release.title']) {
    assert(rendered.includes(value), value);
  }
  assert(!rendered.includes('<script>demo</script>'));
  assert(!rendered.includes(key));
  assert(!(await (await get('/admin')).text()).includes('Distribution blocked'));
  assert.deepEqual(await (await get('/healthz')).json(), { status: 'ok' });
  assert.deepEqual(await (await get('/readyz')).json(), { status: 'ready', scope: 'local' });
});
