import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { openStorage } from '../src/admin/storage.js';
import { inspectWave, checksum } from '../src/media/wave.js';
import { eligibility } from '../src/media/assets.js';

function tone() {
  const bytes = Buffer.alloc(44 + 32000);
  bytes.write('RIFF');
  bytes.writeUInt32LE(bytes.length - 8, 4);
  bytes.write('WAVEfmt ', 8);
  bytes.writeUInt32LE(16, 16);
  bytes.writeUInt16LE(1, 20);
  bytes.writeUInt16LE(1, 22);
  bytes.writeUInt32LE(8000, 24);
  bytes.writeUInt32LE(16000, 28);
  bytes.writeUInt16LE(2, 32);
  bytes.writeUInt16LE(16, 34);
  bytes.write('data', 36);
  bytes.writeUInt32LE(32000, 40);
  for (let i = 0; i < 16000; i++) bytes.writeInt16LE(Math.round(20000 * Math.sin(i * Math.PI / 10)), 44 + 2 * i);
  return bytes;
}

test('PCM inspection rejects truncated, unsupported, malformed and excessive data', () => {
  assert.deepEqual(inspectWave(tone()), {
    format: 'WAV', codec: 'pcm_s16le', sampleRate: 8000, channels: 1, durationMs: 2000, peak: 20000,
  });
  for (const offset of [0, 4, 8, 16, 20, 22, 24, 28, 32, 34, 36, 40]) {
    const bytes = tone();
    bytes[offset] ^= 4;
    assert.throws(() => inspectWave(bytes));
  }
  assert.throws(() => inspectWave(tone().subarray(0, 200)));
  assert.throws(() => inspectWave(Buffer.alloc(1048577)));
});

test('named preview is bound to reviewed bytes, range, territory, role and current decision across restart', { timeout: 20000 }, async t => {
  const root = mkdtempSync(join(tmpdir(), 'wp006-'));
  const directory = join(root, 'local');
  const key = randomBytes(32).toString('hex');
  const read = () => JSON.parse(readFileSync(join(directory, 'catalog.json'))).data;
  let base, child, done;
  async function start() {
    child = spawn(process.execPath, ['src/server.js'], { env: {
      NODE_ENV: 'test', PORT: '0', MAX_MUSIC_DATA_DIR: directory, MAX_MUSIC_ADMIN_KEY: key,
    }, stdio: ['ignore', 'pipe', 'inherit'] });
    done = once(child, 'close');
    const [line] = await once(child.stdout, 'data');
    base = 'http://127.0.0.1:' + JSON.parse(line).port + '/admin';
  }
  async function stop() {
    child.kill('SIGTERM');
    await done;
  }
  t.after(async () => { await stop(); rmSync(root, { recursive: true, force: true }); });
  await start();
  const post = (path, body, user = {}) => fetch(base + '/' + path, {
    method: 'POST', redirect: 'manual', headers: { Cookie: user.cookie ?? '' },
    body: body instanceof FormData ? body : new URLSearchParams({ csrf: user.csrf, ...body }),
  });
  async function login(name, key) {
    const response = await post('login', { name, key });
    assert.equal(response.status, 303);
    const cookie = response.headers.get('set-cookie').split(';')[0];
    const page = await (await fetch(base, { headers: { Cookie: cookie } })).text();
    return { cookie, csrf: page.match(/name="csrf" value="(\w+)"/)[1] };
  }
  const admin = await login('local-operator', key);
  const passwords = {};
  for (const [name, role] of Object.entries({ editor: 'Catalog Editor', reviewer: 'Rights Reviewer', auditor: 'Auditor' })) {
    passwords[name] = randomBytes(24).toString('hex');
    assert.equal((await post('staff', { name, role, password: passwords[name] }, admin)).status, 303);
  }
  const editor = await login('editor', passwords.editor);
  const reviewer = await login('reviewer', passwords.reviewer);
  const metadata = JSON.stringify({
    submissionKey: 'media-test', provenance: { source: 'synthetic', reference: 'Generated tone' },
    parties: [{ id: 'a', name: 'Test oscillator' }], rightsHolders: [{ id: 'h', name: 'Fixture' }],
    release: { title: 'Signal Lab', type: 'single', artistIds: ['a'], rightsHolderIds: ['h'] },
    tracks: [{ title: '400 Hz', position: 1, artistIds: ['a'] }],
  });
  assert.equal((await post('ingest', { metadata }, editor)).status, 303);
  const [id, release] = read().releases[0];
  const recording = release.recordings[0].id;
  const upload = (user, bytes, target = recording) => {
    const body = new FormData();
    for (const [k, v] of Object.entries({ csrf: user.csrf, synthetic: 'yes', release: id, recording: target })) body.set(k, v);
    body.set('audio', new Blob([bytes]), 'tone.wav');
    return post('upload', body, user);
  };
  assert.equal((await upload(reviewer, tone())).status, 403);
  assert.equal((await upload(editor, tone(), '../catalog.json')).status, 400);
  assert.equal((await upload(editor, Buffer.from('OggS invalid'))).status, 422);
  assert.equal((await upload(editor, Buffer.alloc(1056000))).status, 413);
  assert.equal((await upload(editor, tone())).status, 303);
  assert.equal((await upload(editor, tone())).status, 409);
  const asset = read().assets[0];
  const play = (user, range, target = asset.id) => fetch(base + '/play?id=' + encodeURIComponent(target), {
    headers: { Cookie: user?.cookie ?? '', ...(range ? { Range: range } : {}) },
  });
  assert.equal((await play(editor)).status, 403);
  const scope = { composition: 'syn-1', master: 'syn-2', document: 'syn-3', territory: 'US',
    usage: 'preview', from: '2025-01-01', until: '2099-01-01' };
  assert.equal((await post('review', { ...scope, id, revision: 1 }, editor)).status, 303);
  assert.equal((await play(editor)).status, 403);
  const decision = { id, revision: 2, decision: 'APPROVED_FOR_DEFINED_SCOPE', rationale: 'Synthetic scope only' };
  assert.equal((await post('decide', decision, reviewer)).status, 303);
  const reviewed = read().releases[0][1];
  const check = (r, territory = 'US') => eligibility(asset, r, { role: 'Catalog Editor' }, '2026-12-20', territory);
  assert(check(reviewed, 'GB'));
  assert(check({ ...reviewed, tracks: [] }));
  assert(check({ ...reviewed, media: [] }));
  for (const patch of [{ usage: 'stream' }, { media: [] }, { until: '2026-01-01' }]) {
    assert(check({ ...reviewed, evidence: { ...reviewed.evidence, ...patch } }));
  }
  await stop();
  await start();
  assert.deepEqual(read().assets, [asset]);
  assert.equal(asset.sha256, checksum(tone()));
  assert.deepEqual(Buffer.from(read().originals[asset.id], 'base64'), tone());
  assert.equal((await play()).status, 401);
  assert.equal((await play(editor)).status, 401);
  assert.equal((await play(await login('auditor', passwords.auditor))).status, 403);
  const reader = await login('reviewer', passwords.reviewer);
  assert.equal((await play(reader, null, '../catalog.json')).status, 404);
  const response = await play(reader);
  assert.equal(response.status, 200);
  const bytes = Buffer.from(await response.arrayBuffer());
  assert.equal(inspectWave(bytes).peak, 16384);
  assert.equal(checksum(bytes), asset.previewHash);
  for (const [header, start, end] of [['bytes=0-43', 0, 44], ['bytes=-10', bytes.length - 10, bytes.length], ['bytes=99-', 99, bytes.length]]) {
    const partial = await play(reader, header);
    assert.equal(partial.status, 206);
    assert.equal(partial.headers.get('content-range'), `bytes ${start}-${end - 1}/${bytes.length}`);
    assert.deepEqual(Buffer.from(await partial.arrayBuffer()), bytes.subarray(start, end));
  }
  assert.equal((await play(reader, 'bytes=999999-')).status, 416);
  const transaction = openStorage(directory);
  transaction(data => { data.originals[asset.id] = 'AAAA'; });
  assert.equal((await play(reader)).status, 409);
  assert.equal(read().assets[0].state, 'quarantined');
  transaction(data => { data.assets = [asset]; data.originals[asset.id] = tone().toString('base64'); });
  assert.equal((await play(reader)).status, 200);
  assert.equal((await post('decide', { ...decision, decision: 'REVOKED', revision: 3 }, reader)).status, 303);
  assert.equal((await play(reader, 'bytes=0-')).status, 403);
  for (const type of ['media_registered', 'media_rejected', 'media_validated', 'preview_processed',
    'playback_access', 'playback_denied', 'media_quarantined']) {
    assert(read().audit.some(e => e.type === type && e.actor), type);
  }
});
