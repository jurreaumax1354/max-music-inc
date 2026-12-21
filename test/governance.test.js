import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { openStorage } from '../src/admin/storage.js';
import { approved, changeRelease, matchesScope, status } from '../src/catalog/rights.js';

const secret = () => randomBytes(32).toString('hex');
function sandbox(t) {
  const root = mkdtempSync(join(tmpdir(), 'wp005-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return join(root, 'private');
}

test('first run creates storage; interrupted changes roll back; damaged or lost files fail closed', t => {
  const directory = sandbox(t);
  const transaction = openStorage(directory);
  const file = join(directory, 'catalog.json');
  const original = readFileSync(file, 'utf8');
  assert.throws(() => transaction(data => { data.audit.push({}); throw Error('interrupt'); }));
  assert.equal(readFileSync(file, 'utf8'), original);
  for (const content of ['{', original.replace('"audit":[]', '"audit":[{}]')]) {
    writeFileSync(file, content);
    assert.throws(() => openStorage(directory));
    assert.equal(readFileSync(file, 'utf8'), content);
  }
  rmSync(file);
  assert.throws(() => openStorage(directory));
  writeFileSync(file, original);
  assert.deepEqual(openStorage(directory)(data => data.audit), []);
});

const scope = { master: 'syn-1', composition: 'syn-2', document: 'syn-3',
  territory: 'CA', usage: 'stream', from: '2025-01-01', until: '2099-01-01' };

test('synthetic scope is exact, time bounded and revocable; distribution stays blocked', () => {
  const release = { id: 'r', rightsStatus: 'unverified', rightsHolderIds: ['h'], recordings: [],
    state: 'restricted', distributionReady: false };
  function check(expected, today = '2026-01-01') {
    assert.equal(status(release, today), expected);
    assert.equal(release.distributionReady, false);
    assert.equal(release.state, 'restricted');
  }
  const apply = (action, fields) => changeRelease(release, action, new URLSearchParams({
    revision: release.revision ?? 0, ...fields,
  }), action === 'review' ? 'creator' : 'independent', '2026-01-01');
  const decide = decision => apply('decide', { decision, rationale: 'Synthetic response' });
  check('NOT_SUBMITTED');
  for (const [key, value] of [['document', ''], ['territory', '*'], ['usage', 'any'], ['until', '2026-02-30']]) {
    apply('review', { ...scope, [key]: value });
    check('PENDING_REVIEW');
    assert.match(decide(approved), /Incomplete/);
    decide('NEEDS_EVIDENCE');
    check('NEEDS_EVIDENCE');
  }
  apply('review', scope);
  decide('REJECTED');
  check('REJECTED');
  apply('review', scope);
  decide(approved);
  check(approved);
  assert(matchesScope(release, 'CA', 'stream', '2026-01-01'));
  assert(!matchesScope(release, 'CA', 'stream', '2024-12-31'));
  assert(!matchesScope(release, 'US', 'stream', '2026-01-01'));
  assert(!matchesScope(release, 'CA', 'preview', '2026-01-01'));
  check('EXPIRED', scope.until);
  assert(!matchesScope(release, 'CA', 'stream', scope.until));
  decide('REVOKED');
  check('REVOKED');
  assert(!matchesScope(release, 'CA', 'stream', '2026-01-01'));
});

test('named HTTP workflow persists across process restart and rejects escalation, tampering and stale sessions', { timeout: 15000 }, async t => {
  const directory = sandbox(t);
  const key = secret();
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
  t.after(stop);
  await start();
  const post = (path, fields, user = {}) => fetch(base + '/' + path, {
    method: 'POST', redirect: 'manual', headers: { Cookie: user.cookie ?? '' },
    body: new URLSearchParams({ csrf: user.csrf, ...fields }),
  });
  const get = user => fetch(base, { headers: { Cookie: user.cookie } });
  async function login(name, key) {
    const res = await post('login', { name, key });
    assert.equal(res.status, 303);
    const user = { cookie: res.headers.get('set-cookie').split(';')[0] };
    const page = await (await get(user)).text();
    assert(page.includes(name));
    user.csrf = page.match(/name="csrf" value="(\w+)"/)[1];
    return user;
  }
  const admin = await login('local-operator', key);
  const users = {};
  const passwords = {};
  for (const [name, role] of Object.entries({ editor: 'Catalog Editor', reviewer: 'Rights Reviewer', auditor: 'Auditor' })) {
    passwords[name] = secret();
    assert.equal((await post('staff', { name, role, password: passwords[name] }, admin)).status, 303);
    users[name] = await login(name, passwords[name]);
  }
  const { editor, reviewer, auditor } = users;
  assert.equal((await post('login', { name: 'editor', key: secret() })).status, 401);
  for (const user of [editor, reviewer, auditor]) {
    assert.equal((await post('staff', { name: 'editor', role: 'Administrator' }, user)).status, 403);
  }
  for (const user of [admin, editor, auditor]) assert.equal((await post('decide', {}, user)).status, 403);
  for (const user of [reviewer, auditor]) {
    for (const action of ['review', 'edit', 'ingest']) assert.equal((await post(action, {}, user)).status, 403);
  }
  const metadata = JSON.stringify({
    submissionKey: 'test', provenance: { source: 'synthetic', reference: 'fixture' },
    parties: [{ id: 'a', name: 'Synthetic' }], rightsHolders: [{ id: 'h', name: 'Fixture' }],
    release: { title: 'Original', type: 'single', artistIds: ['a'], rightsHolderIds: ['h'] },
    tracks: [{ title: 'Test', position: 1, artistIds: ['a'] }],
  });
  assert.equal((await post('ingest', { metadata }, editor)).status, 303);
  assert.equal((await post('ingest', { metadata: '{}' }, editor)).status, 303);
  const file = join(directory, 'catalog.json');
  const read = () => JSON.parse(readFileSync(file)).data;
  const id = read().releases[0][0];
  assert.equal((await post('edit', { id, revision: 0, title: 'Corrected' }, editor)).status, 303);
  assert.equal((await post('review', { ...scope, id, revision: 1 }, editor)).status, 303);
  const decision = { id, revision: 2, decision: approved, rationale: 'Synthetic only', territory: 'GB' };
  assert.equal((await post('decide', decision, reviewer)).status, 303);
  assert.equal((await post('decide', decision, reviewer)).status, 409);
  const before = read();
  assert.equal(before.releases[0][1].evidence.territory, 'CA');
  assert.equal(before.releases[0][1].decision.reviewer, 'reviewer');
  assert.equal(before.releases[0][1].distributionReady, false);
  assert(before.audit.every(entry => entry.actor));
  assert(before.submissions[0][1].history.every(entry => entry.actor === 'editor'));
  assert(!JSON.stringify(before).includes(passwords.editor));
  await stop();
  await start();
  assert.equal((await get(auditor)).status, 401);
  const reader = await login('auditor', passwords.auditor);
  const restored = read();
  for (const field of ['releases', 'submissions', 'keys']) assert.deepEqual(restored[field], before[field]);
  assert.deepEqual(restored.audit.slice(0, before.audit.length), before.audit);
  assert.match(await (await get(reader)).text(), /Corrected/);
  const writer = await login('editor', passwords.editor);
  assert.equal((await post('ingest', { metadata }, writer)).status, 409);
  const root = await login('local-operator', key);
  assert.equal((await post('staff', { name: 'editor', role: 'disabled' }, root)).status, 303);
  assert.equal((await get(writer)).status, 401);
  assert.equal((await post('logout', {}, reader)).status, 303);
  assert.equal((await get(reader)).status, 401);
});
