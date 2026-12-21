import { spawnSync } from 'node:child_process';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, existsSync, readFileSync, writeFileSync, rmSync, copyFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { openStorage, parseSnapshot, serialize, witnessPath } from '../src/admin/storage.js';
import { changeStaff, authenticate } from '../src/admin/staff.js';
import { createIngestionStore } from '../src/catalog/ingestion.js';
import { approved, changeRelease, matchesScope } from '../src/catalog/rights.js';
import { checksum } from '../src/media/wave.js';
import { register, playback } from '../src/media/assets.js';
import { createCheckpoint, verifyCheckpoint } from '../src/recovery/checkpoint.js';
import { reconcile } from '../src/recovery/reconcile.js';

const pin = path => checksum(readFileSync(path));
const read = path => parseSnapshot(readFileSync(path));
const actor = 'drill-operator';
const today = '2025-01-01';
function audit(data) {
  return (type, detail = {}) => data.audit.push({ type, actor, at: new Date().toISOString(), ...detail });
}
function release(data, name) {
  const store = createIngestionStore(data, actor);
  const result = store.submit({
    submissionKey: name, provenance: { source: 'synthetic', reference: 'test' },
    parties: [{ id: 'a', name: 'A' }], rightsHolders: [{ id: 'h', name: 'H' }],
    release: { title: name, type: 'single', artistIds: ['a'], rightsHolderIds: ['h'] },
    tracks: [{ title: name, position: 1, artistIds: ['a'] }],
  });
  assert.equal(result.kind, 'accepted');
  Object.assign(data, store.snapshot());
  audit(data)('accepted', { submissionId: result.id });
  return data.releases.at(-1)[1];
}
function media(data, r, value) {
  const bytes = Buffer.from('524946462600000057415645666d74201000000001000100401f0000803e00000200100064617461020000000000', 'hex');
  bytes.writeInt16LE(value, 44);
  const fields = new Map(Object.entries({
    audio: { name: 'test.wav', bytes }, synthetic: 'yes', release: r.id, recording: r.recordings[0].id,
    reason: 'test replacement', revision: String(r.revision), version: r.media?.[0].id,
  }));
  assert(register(data, fields, actor, today, audit(data), r.media ? 'replace' : 'upload').location);
}
function rights(data, r, decision, overrides = {}) {
  const action = decision ? 'decide' : 'review';
  const form = new URLSearchParams({
    composition: 'syn-1', master: 'syn-2', document: 'syn-3', from: today,
    territory: 'US', usage: 'preview', until: '2099-01-01', ...overrides,
    decision, rationale: 'Synthetic', revision: r.revision ?? 0,
  });
  assert.equal(changeRelease(r, action, form, decision ? 'reviewer' : actor, today), undefined);
  audit(data)(action, { releaseId: r.id, state: r.rightsStatus, evidence: r.evidence, decision: r.decision });
}
function staff(data, name, role, password = '') {
  assert.equal(changeStaff(data, new URLSearchParams({ name, role, password }), actor), undefined);
  audit(data)('staff_changed', { name, role });
}
function fixture(t, seed = () => {}) {
  const root = mkdtempSync(join(tmpdir(), 'recovery-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const dir = join(root, 'live');
  const live = join(dir, 'catalog.json');
  const witness = witnessPath(dir);
  const head = join(witness, 'head.json');
  const file = join(root, 'checkpoint');
  const transaction = openStorage(dir);
  transaction(seed);
  const cp = createCheckpoint(dir, pin(live), file, actor);
  function run(expected = pin(head)) {
    const out = join(root, randomUUID());
    const result = reconcile(file, cp.pin, witness, expected, out, actor);
    assert.deepEqual(JSON.parse(readFileSync(join(out, 'report.json'))), JSON.parse(JSON.stringify(result)));
    const staged = join(out, 'reconciled.json');
    assert.equal(existsSync(staged), result.status === 'RESTRICTED');
    return { result, staged, out };
  }
  return { dir, live, witness, head, file, transaction, cp, run };
}

test('checkpoint provenance, trusted pin, coverage and predecessor are mandatory', t => {
  const { dir, live, file, cp } = fixture(t, data => media(data, release(data, 'song'), 1));
  const { manifest } = verifyCheckpoint(file, cp.pin);
  assert.equal(manifest.media.length, 1);
  assert.equal(manifest.snapshotSha256, pin(live));
  const second = createCheckpoint(dir, pin(live), file + '2', actor);
  assert.equal(verifyCheckpoint(file + '2', second.pin).manifest.parent, cp.id);
  const modified = JSON.parse(readFileSync(file));
  delete modified.manifest.operator;
  writeFileSync(file, JSON.stringify(modified));
  assert.throws(() => verifyCheckpoint(file, cp.pin), /PIN_MISMATCH/);
  assert.throws(() => verifyCheckpoint(file, pin(file)), /INCOMPLETE_PROVENANCE/);
  assert.throws(() => createCheckpoint(dir, cp.pin, file + '3', actor), /SOURCE_PIN/);
});

test('later revocation, expiration, changed scope and evidence cannot become playback grants', t => {
  const { transaction, run, head } = fixture(t, data => {
    for (const title of ['revoked', 'expired', 'scope']) {
      const r = release(data, title);
      rights(data, r, null, title === 'expired' ? { until: '2025-02-01' } : {});
      rights(data, r, approved);
    }
  });
  transaction(data => {
    rights(data, data.releases[0][1], 'REVOKED');
    const r = data.releases[2][1];
    rights(data, r, 'REVOKED');
    rights(data, r, null, { territory: 'CA', usage: 'stream', document: 'syn-4' });
    rights(data, r, approved);
  });
  const { result, staged } = run();
  assert.equal(result.status, 'RESTRICTED');
  const state = read(staged);
  const releases = state.releases.map(pair => pair[1]);
  assert.deepEqual(releases.map(r => r.rightsStatus), ['REVOKED', 'EXPIRED', 'NEEDS_EVIDENCE']);
  assert.equal(releases[2].evidence.document, 'syn-4');
  assert(!matchesScope(releases[2], 'CA', 'stream', today));
  assert(result.changes.some(c => c.type === 'RIGHTS_REVOKED'));
  assert.deepEqual(state.audit.slice(0, result.headSequence), read(head).audit);
  assert.equal(state.audit.at(-1).runId, result.runId);
  assert.deepEqual(run().result.events, result.events);
});

test('later staff creation, suspension, demotion, and logout survive; staged output cannot start', t => {
  const password = randomUUID();
  const { transaction, run, head } = fixture(t, data => {
    staff(data, 'editor', 'Catalog Editor', password);
    staff(data, 'admin', 'Administrator', randomUUID());
  });
  transaction(data => {
    staff(data, 'editor', 'disabled');
    staff(data, 'admin', 'Auditor');
    staff(data, 'new-user', 'Rights Reviewer', randomUUID());
    audit(data)('logout');
  });
  const { result, staged, out } = run();
  const state = read(staged);
  assert.deepEqual(state.staff.map(u => u.role), ['disabled', 'Auditor', 'Rights Reviewer']);
  assert(!authenticate(state, new URLSearchParams({ name: 'editor', key: password }), randomUUID()));
  assert(state.staff.every((u,i) => u.version > read(head).staff[i].version));
  assert.deepEqual(result.events.map(e => e.type), ['staff_changed', 'staff_changed', 'staff_changed', 'logout']);
  assert.deepEqual(result.changes.map(c => c.type), ['STAFF_SUSPENDED', 'ROLE_REDUCED', 'STAFF_CREATED']);
  copyFileSync(staged, join(out, 'catalog.json'));
  assert.throws(() => openStorage(out), /RECOVERY_HOLD/);
});

test('replacement and new release survive loss of live file; old version stays denied', t => {
  const { live, transaction, run } = fixture(t, data => {
    const r = release(data, 'original');
    media(data, r, 1);
    rights(data, r);
    rights(data, r, approved);
  });
  transaction(data => {
    media(data, data.releases[0][1], 2);
    media(data, release(data, 'new'), 3);
  });
  rmSync(live);
  const { result, staged } = run();
  assert.equal(result.status, 'RESTRICTED');
  const data = read(staged);
  assert.equal(data.assets.length, 3);
  assert.equal(data.releases.length, 2);
  assert.equal(data.releases[0][1].media[0].id, data.assets[1].id);
  for (const a of data.assets) {
    assert.equal(playback(data, a.id, { role: 'Catalog Editor' }, today, 'US', undefined, audit(data)).status, 403);
  }
});

test('missing, duplicated, reordered, rewritten and truncated events block output', t => {
  const { head, transaction, run } = fixture(t);
  transaction(data => { audit(data)('login'); audit(data)('logout'); audit(data)('login'); });
  const original = read(head);
  for (const [conflict, change] of [
    ['MISSING_EVENT_RANGE', a => a.splice(1,1)],
    ['DUPLICATE_EVENT', a => a.splice(2,0,a[1])],
    ['REORDERED_EVENT', a => [a[2],a[1]] = [a[1],a[2]]],
    ['EVENT_INTEGRITY', a => a[1].type = 'logout'],
    ['MISSING_EVENT_RANGE', a => a.pop()],
  ]) {
    const data = structuredClone(original);
    change(data.audit);
    writeFileSync(head, serialize(data));
    const report = run().result;
    assert.equal(report.conflict, conflict);
    if (conflict === 'MISSING_EVENT_RANGE') assert.equal(report.range.first, report.range.last);
  }
});

test('conflicting evidence, staff, historical checksums and damaged bytes fail closed', t => {
  const { head, run } = fixture(t, data => {
    const r = release(data, 'song');
    media(data, r, 1);
    rights(data, r);
    rights(data, r, approved);
    staff(data, 'editor', 'Catalog Editor', randomUUID());
    staff(data, 'editor', 'disabled');
  });
  const source = read(head);
  for (const [conflict, change] of [
    ['RIGHTS_EVIDENCE_CONFLICT', d => d.releases[0][1].evidence.territory = 'GB'],
    ['STAFF_CONFLICT', d => d.staff[0].role = 'Administrator'],
    ['PROJECTION_CONFLICT', d => d.releases[0][1].title = 'unlogged'],
    ['HISTORICAL_MEDIA_CHANGED', d => d.assets[0].sha256 = 'bad'],
    ['MEDIA_INTEGRITY', d => delete d.originals[d.assets[0].id]],
    ['HISTORICAL_MEDIA_REMOVED', d => d.assets = []],
  ]) {
    const data = structuredClone(source);
    change(data);
    writeFileSync(head, serialize(data));
    assert.equal(run().result.conflict, conflict);
  }
});

test('stale live authority, interrupted commit, missing witness and stale trusted pin are refused', t => {
  const { transaction, witness, head, run, live, dir } = fixture(t);
  const old = readFileSync(live);
  transaction(data => audit(data)('logout'));
  assert.equal(run(checksum(old)).result.conflict, 'STALE_OR_UNVERIFIED_HEAD');
  writeFileSync(live, old);
  assert.throws(() => openStorage(dir), /AUTHORITY_MISMATCH/);
  writeFileSync(join(witness, 'pending'), 'interrupted');
  assert.equal(run().result.conflict, 'INTERRUPTED_COMMIT');
  rmSync(witness, { recursive: true });
  assert.equal(run(checksum(old)).result.conflict, 'MISSING_AUTHORITY');
  assert.throws(() => openStorage(dir));
});

test('read-only stage verification refuses tampering, even with a rehashed report, and later activity', t => {
  const { transaction, file, cp, witness, head, run } = fixture(t, data => {
    const r = release(data, 'staged');
    media(data, r, 5);
    rights(data, r);
    rights(data, r, approved);
  });
  const { result, staged, out } = run();
  const report = join(out, 'report.json');
  const pins = () => [file, head, report, staged].map(pin);
  const before = pins();
  const verify = (authority = before[1], trusted = before[2]) =>
    spawnSync(process.execPath, ['scripts/recovery.js', 'verify-stage', file, cp.pin,
      witness, authority, out, trusted], { encoding: 'utf8' });
  const good = verify();
  assert.equal(good.status, 0, good.stderr);
  assert.equal(JSON.parse(good.stdout).status, 'VERIFIED_RESTRICTED');
  assert.deepEqual(pins(), before);
  const original = readFileSync(staged);
  const originalReport = readFileSync(report);
  writeFileSync(staged, readFileSync(head));
  assert.match(verify().stderr, /STAGE_MISMATCH/);
  writeFileSync(report, JSON.stringify({ ...result, resultSha256: pin(staged) }));
  assert.match(verify().stderr, /REPORT_PIN_MISMATCH/);
  assert.match(verify(before[1], pin(report)).stderr, /STAGE_MISMATCH/);
  writeFileSync(staged, original);
  writeFileSync(report, originalReport);
  transaction(data => rights(data, data.releases[0][1], 'REVOKED'));
  assert.match(verify().stderr, /STALE_OR_UNVERIFIED_HEAD/);
  assert.match(verify(pin(head)).stderr, /STAGE_MISMATCH/);
});

test('simulated custody stages later suspension and revocation after loss of local sources', async t => {
  const { capture } = await import('../src/recovery/custody.js');
  const { lab } = await import('../support/simulated-custody.js');
  const { transaction, file, cp, witness, head, live } = fixture(t, data => {
    const r = release(data, 'custody');
    media(data, r, 10);
    rights(data, r);
    rights(data, r, approved);
    staff(data, 'editor', 'Catalog Editor', randomUUID());
  });
  const { client, publish } = lab();
  const before = capture(file, cp.pin, witness, pin(head));
  const old = await client.deposit(before);
  publish(old, before.identity);
  transaction(data => {
    staff(data, 'editor', 'disabled');
    rights(data, data.releases[0][1], 'REVOKED');
  });
  const after = capture(file, cp.pin, witness, pin(head));
  const receipt = await client.deposit(after);
  publish(receipt, after.identity);
  for (const path of [live, file, head]) rmSync(path);
  const out = file + '-drill';
  await assert.rejects(client.recover(old, before.identity, out, actor), /STALE/);
  const result = await client.recover(receipt, after.identity, out, actor);
  assert.equal(result.status, 'SIMULATED_RESTRICTED_STAGE');
  assert.equal(result.independentCustody, false);
  assert.equal(result.externalFreshness, false);
  assert.equal(result.restored, false);
  const data = read(join(out, 'reconciled.json'));
  assert.equal(data.staff[0].role, 'disabled');
  assert.equal(data.releases[0][1].rightsStatus, 'REVOKED');
  assert.equal(data.assets.length, 1);
  assert.equal(data.recoveryHold, result.runId);
});

test('durable publication restart retains later revocation, suspension, role reduction and replacement', async t => {
  const { initialize, openPublication } = await import('../support/publication.js');
  const { capture } = await import('../src/recovery/custody.js');
  const { transaction, file, cp, witness, head } = fixture(t, data => {
    const r = release(data, 'revoked');
    media(data, r, 1);
    rights(data, r);
    rights(data, r, approved);
    media(data, release(data, 'replacement'), 2);
    staff(data, 'editor', 'Catalog Editor', randomUUID());
    staff(data, 'admin', 'Administrator', randomUUID());
  });
  const dir = file + '-journal';
  initialize(dir, actor);
  const journal = () => openPublication(dir, actor);
  const announce = () => journal().announce(capture(file, cp.pin, witness, pin(head)));
  await announce();
  await journal().resume();
  transaction(data => {
    rights(data, data.releases[0][1], 'REVOKED');
    media(data, data.releases[1][1], 3);
    staff(data, 'editor', 'disabled');
    staff(data, 'admin', 'Auditor');
  });
  await announce();
  const restart = spawnSync(process.execPath, ['--input-type=module', '-e',
    "import {openPublication} from './support/publication.js'; await openPublication(process.argv[1], 'restart').resume()", dir]);
  assert.equal(restart.status, 0, restart.stderr.toString());
  const out = file + '-stage';
  await journal().recover(journal().inspect().receipt, out);
  const data = read(join(out, 'reconciled.json'));
  assert.deepEqual(data.staff.map(u => u.role), ['disabled', 'Auditor']);
  assert.equal(data.releases[0][1].rightsStatus, 'REVOKED');
  assert.equal(data.assets.length, 3);
  assert.equal(data.releases[1][1].media[0].id, data.assets[2].id);
  assert(data.recoveryHold);
});
