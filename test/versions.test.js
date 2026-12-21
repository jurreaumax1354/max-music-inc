import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { openStorage } from '../src/admin/storage.js';
import { changeStaff } from '../src/admin/staff.js';
import { checksum } from '../src/media/wave.js';
import { approved } from '../src/catalog/rights.js';
import { playback } from '../src/media/assets.js';

function wav(sample) {
  const header = Buffer.from('524946462800000057415645666d74201000000001000100401f0000803e0000020010006461746104000000', 'hex');
  const buffer = Buffer.concat([header, Buffer.alloc(4)]);
  buffer.writeInt16LE(sample, 44);
  return buffer;
}

async function setup(t) {
  const root = mkdtempSync(join(tmpdir(), 'wp007-'));
  const directory = join(root, 'data');
  const transaction = openStorage(directory);
  const accounts = { editor: 'Catalog Editor', reviewer: 'Rights Reviewer', auditor: 'Auditor' };
  const passwords = {};
  transaction(data => {
    for (const [name, role] of Object.entries(accounts)) {
      passwords[name] = randomBytes(24).toString('hex');
      assert.equal(changeStaff(data, new URLSearchParams({ name, role, password: passwords[name] }), 'local-operator'), undefined);
    }
  });
  const child = spawn(process.execPath, ['src/server.js'], { env: {
    NODE_ENV: 'test', PORT: '0', MAX_MUSIC_DATA_DIR: directory, MAX_MUSIC_ADMIN_KEY: randomBytes(32).toString('hex'),
  }, stdio: ['ignore', 'pipe', 'inherit'] });
  const done = once(child, 'close');
  t.after(async () => { child.kill('SIGTERM'); await done; rmSync(root, { recursive: true, force: true }); });
  const [line] = await once(child.stdout, 'data');
  const base = 'http://127.0.0.1:' + JSON.parse(line).port + '/admin';
  const sessions = {};
  async function post(action, fields, name = 'editor', bytes) {
    const body = bytes ? new FormData() : new URLSearchParams();
    for (const [k,v] of Object.entries(fields)) body.set(k, v);
    if (bytes) {
      body.set('audio', new Blob([bytes]), 'synthetic.wav');
      body.set('synthetic', 'yes');
    }
    if (sessions[name]) body.set('csrf', sessions[name].csrf);
    return fetch(base + '/' + action, {
      method: 'POST', body, redirect: 'manual', headers: { Cookie: sessions[name]?.cookie ?? '' },
    });
  }
  for (const name of Object.keys(accounts)) {
    const response = await post('login', { name, key: passwords[name] }, name);
    const cookie = response.headers.get('set-cookie').split(';')[0];
    const page = await (await fetch(base, { headers: { Cookie: cookie } })).text();
    sessions[name] = { cookie, csrf: page.match(/name="csrf" value="(\w+)"/)[1] };
  }
  const metadata = JSON.stringify({
    submissionKey: 'fixture', provenance: { source: 'synthetic', reference: 'Local studio' },
    parties: [{ id: 'a', name: 'Synth' }], rightsHolders: [{ id: 'h', name: 'Fixture' }],
    release: { title: 'Version study', type: 'single', artistIds: ['a'], rightsHolderIds: ['h'] },
    tracks: [{ title: 'Tone', position: 1, artistIds: ['a'] }],
  });
  assert.equal((await post('ingest', { metadata })).status, 303);
  const read = () => transaction(data => data);
  const [id, release] = read().releases[0];
  const target = { release: id, recording: release.recordings[0].id };
  const current = () => read().releases[0][1];
  const play = version => fetch(base + '/play?id=' + version, {
    headers: { Cookie: sessions.reviewer.cookie, Range: 'bytes=44-47' },
  });
  const change = (action, version, bytes, user = 'editor', revision = current().revision) =>
    post(action, { ...target, version, revision, reason: 'Synthetic drill' }, user, bytes);
  const review = () => post('review', {
    id, revision: current().revision, composition: 'syn-1', master: 'syn-2', document: 'syn-3',
    territory: 'US', usage: 'preview', from: '2020-01-01', until: '2099-01-01',
  });
  const decide = (decision = approved, name = 'reviewer') => post('decide', {
    id, revision: current().revision, decision, rationale: 'Test decision',
  }, name);
  const approve = async () => {
    assert.equal((await review()).status, 303);
    assert.equal((await decide()).status, 303);
  };
  assert.equal((await post('upload', target, 'editor', wav(100))).status, 303);
  const a = read().assets[0];
  assert.equal(a.versionId, a.id);
  assert.equal(a.sha256, checksum(wav(100)));
  assert.equal(a.actor, 'editor');
  await approve();
  return { read, current, change, review, decide, approve, play, transaction, a };
}

test('replacement preserves history, rejects duplicates and stale editors, and rollback requires review', async t => {
  const { a, read, current, change, approve, play, decide, transaction } = await setup(t);
  const before = current();
  assert.equal((await play(a.id)).status, 206);
  for (const role of ['reviewer', 'auditor']) {
    for (const op of ['replace', 'restore', 'rollback']) {
      assert.equal((await change(op, a.id, op === 'rollback' ? null : wav(200), role)).status, 403);
    }
  }
  assert.equal((await decide(approved, 'editor')).status, 403);
  assert.equal((await change('replace', a.id, wav(100))).status, 409);
  assert.equal((await change('replace', a.id, Buffer.from('bad'))).status, 422);
  assert.deepEqual(current(), before);
  assert.equal((await change('replace', a.id, wav(200))).status, 303);
  const b = read().assets[1];
  assert.equal(b.previousId, a.id);
  assert.notEqual(b.versionId, a.versionId);
  assert.equal(b.reason, 'Synthetic drill');
  assert.deepEqual(read().assets[0], a);
  assert.equal(read().originals[a.id], wav(100).toString('base64'));
  assert.equal((await change('replace', b.id, wav(300), 'editor', before.revision)).status, 409);
  assert.equal(current().rightsStatus, 'NOT_SUBMITTED');
  assert.equal((await play(a.id)).status, 403);
  assert.equal((await play(b.id)).status, 403);
  await approve();
  assert.equal((await play(a.id)).status, 403);
  assert.equal(current().decision.media[0].versionId, b.id);
  const partial = await play(b.id);
  assert.equal(partial.status, 206);
  assert.deepEqual(Buffer.from(await partial.arrayBuffer()), wav(200).subarray(44));
  for (const field of ['versionId', 'sha256']) {
    transaction(data => { data.releases[0][1].decision.media[0][field] = a[field]; });
    assert.equal((await play(b.id)).status, 403);
    transaction(data => { data.releases[0][1].decision.media[0][field] = b[field]; });
  }
  const emulate = (today, region) => playback(read(), b.id, { role: 'Catalog Editor' }, today, region, undefined, () => {});
  transaction(data => { data.releases[0][1].evidence.territory = 'CA'; });
  assert.equal(emulate('2026-01-01', 'CA').status, 403);
  transaction(data => { data.releases[0][1].evidence.territory = 'US'; });
  assert.equal(emulate('2099-01-01', 'US').status, 403);
  assert.equal(emulate('2026-01-01', 'CA').status, 403);
  assert.equal((await decide('REVOKED')).status, 303);
  assert.equal((await play(b.id)).status, 403);
  assert.equal((await change('rollback', a.id)).status, 303);
  assert.equal((await play(a.id)).status, 403);
  await approve();
  assert.equal((await play(a.id)).status, 206);
  assert.equal((await play(b.id)).status, 403);
  assert.equal(current().distributionReady, false);
  for (const type of ['media_rejected','media_replaced','review_invalidated','media_rollback','playback_denied','playback_access']) {
    assert(read().audit.some(e => e.type === type && e.actor && e.at), type);
  }
});

test('missing and corrupted originals fail closed; exact recovery preserves identity; changed recovery forks', async t => {
  const { a, change, current, review, decide, approve, play, read, transaction } = await setup(t);
  const history = read().audit;
  transaction(data => { delete data.originals[a.id]; });
  assert.equal((await play(a.id)).status, 409);
  assert.equal((await change('restore', a.id, wav(100))).status, 303);
  assert.deepEqual(read().assets[0], a);
  assert.equal((await play(a.id)).status, 403);
  assert.equal((await review()).status, 303);
  transaction(data => { data.originals[a.id] = wav(777).toString('base64'); });
  assert.equal((await decide()).status, 409);
  assert.equal((await change('restore', a.id, wav(100))).status, 303);
  await approve();
  transaction(data => { data.originals[a.id] = wav(888).toString('base64'); });
  assert.equal((await play(a.id)).status, 409);
  assert.equal((await change('restore', a.id, wav(100))).status, 303);
  await approve();
  assert.equal((await change('restore', a.id, wav(400))).status, 303);
  const b = read().assets[1];
  assert.equal(b.sourceVersionId, a.id);
  assert.equal(b.sha256, checksum(wav(400)));
  assert.equal(current().decision, undefined);
  assert.equal((await play(b.id)).status, 403);
  assert.equal((await play(a.id)).status, 403);
  assert.deepEqual(read().audit.slice(0, history.length), history);
  assert(read().audit.some(e => e.type === 'media_restored' && e.sha256 === a.sha256));
  assert(read().audit.some(e => e.type === 'media_restored_new_version' && e.assetId === b.id));
  assert.equal(read().originals[a.id], wav(100).toString('base64'));
});
