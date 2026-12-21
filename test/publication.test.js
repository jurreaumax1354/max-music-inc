import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openStorage, witnessPath } from '../src/admin/storage.js';
import { checksum } from '../src/media/wave.js';
import { createCheckpoint } from '../src/recovery/checkpoint.js';
import { capture } from '../src/recovery/custody.js';
import { initialize, openPublication } from '../support/publication.js';

const actor = 'restart-admin';
async function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'publication-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const dir = join(root, 'journal');
  const live = join(root, 'live');
  openStorage(live);
  initialize(dir, actor);
  const open = faults => openPublication(dir, actor, { faults });
  const pin = file => checksum(readFileSync(file));
  function next(name) {
    const file = join(root, name);
    const cp = createCheckpoint(live, pin(join(live, 'catalog.json')), file, actor);
    return capture(file, cp.pin, witnessPath(live), pin(join(witnessPath(live), 'head.json')));
  }
  const first = next('first');
  await open().announce(first);
  await open().resume();
  const before = open().inspect();
  const second = next('second');
  writeFileSync(join(root, 'identity'), JSON.stringify(second.identity));
  writeFileSync(join(root, 'bytes'), second.bytes);
  function worker(action, stop) {
    const child = spawnSync(process.execPath, ['support/publication-worker.js', root, action, stop ?? ''], {
      encoding: 'utf8', env: { ...process.env, TMPDIR: root }, timeout: 10000,
    });
    assert.ifError(child.error);
    if (stop) assert.equal(child.signal, 'SIGKILL', child.stderr);
    else assert.equal(child.status, 0, child.stderr);
    if (action === 'inspect') return JSON.parse(child.stdout);
  }
  return { root, dir, first, second, before, next, worker, open, out: join(root, 'result') };
}

for (const [stop, expected] of [
  ['BEFORE_ANNOUNCEMENT', 'ACCEPTED'],
  ['ANNOUNCED', 'ANNOUNCED'],
  ['PENDING_CUSTODY', 'PENDING_CUSTODY'],
  ['OBJECT_STORED', 'PENDING_CUSTODY'],
  ['CUSTODY_ACKNOWLEDGED', 'CUSTODY_ACKNOWLEDGED'],
  ['DURING_TRUST', 'CUSTODY_ACKNOWLEDGED'],
  ['TRUST_VERIFIED', 'TRUST_VERIFIED'],
  ['ACCEPTED', 'ACCEPTED'],
]) {
  test('SIGKILL and fresh process: ' + stop, async t => {
    const { worker, open, before, second, out } = await fixture(t);
    worker('publish', stop);
    const current = worker('inspect');
    assert.equal(current.status, expected);
    assert.deepEqual(current.audit.slice(0, before.audit.length), before.audit);
    assert(current.audit.every((e, i) => e.sequence === i + 1));
    if (stop === 'BEFORE_ANNOUNCEMENT') {
      assert.deepEqual(current, before);
      return;
    }
    assert.deepEqual(current.identity, second.identity);
    assert.deepEqual(current.previous, before.identity);
    await assert.rejects(open().recover(before.receipt, out), /PUBLICATION_PENDING|STALE_RECEIPT/);
    assert(!existsSync(out));
    if (expected !== 'ACCEPTED') worker('retry');
    const accepted = worker('inspect');
    assert.equal(accepted.status, 'ACCEPTED');
    assert.equal(accepted.receipt.objectId, second.identity.digest);
    assert.equal(accepted.audit.filter(e => e.type === 'OBJECT_STORED').length, 2);
    assert.equal((await open().recover(accepted.receipt, out)).restored, false);
  });
}

test('missing ACK, interrupted retry, conflicting receipt and unavailable trust remain fenced', async t => {
  const { open, worker, second, before, out } = await fixture(t);
  await open().announce(second);
  await assert.rejects(open({ receipt: () => null }).resume(), /NO_ACK/);
  worker('retry', 'ATTEMPT_STARTED');
  assert.equal(worker('inspect').status, 'PENDING_CUSTODY');
  await assert.rejects(open({ receipt: () => before.receipt }).resume(), /RECEIPT_CONFLICT/);
  await assert.rejects(open({ unavailable: true }).resume(), /AUTHORITY_UNAVAILABLE/);
  worker('retry', 'TRUST_VERIFIED');
  await assert.rejects(open({ invalid: true }).resume(), /INVALID_SIGNATURE/);
  await assert.rejects(open().recover(before.receipt, out), /PUBLICATION_PENDING/);
  const state = worker('inspect');
  assert.deepEqual(state.audit.filter(e => e.type === 'REJECTED').map(e => e.reason),
    ['NO_ACK', 'RECEIPT_CONFLICT', 'AUTHORITY_UNAVAILABLE', 'INVALID_SIGNATURE', 'PUBLICATION_PENDING']);
  worker('retry');
  assert.equal(worker('inspect').status, 'ACCEPTED');
});

test('duplicate, conflicting and decreasing announcements cannot replace pending authority', async t => {
  const { open, first, second, next } = await fixture(t);
  await open().announce(second);
  await open().announce(second);
  assert.equal(open().inspect().audit.at(-1).type, 'DUPLICATE_ANNOUNCEMENT');
  await assert.rejects(open().announce(next('third')), /ANNOUNCEMENT_CONFLICT/);
  await open().resume();
  await assert.rejects(open().announce(first), /ROLLBACK/);
  assert.deepEqual(open().inspect().identity, second.identity);
});

test('lost, edited or stale journal and missing mirror fail closed', async t => {
  const { dir, second, open } = await fixture(t);
  const file = join(dir, 'catalog.json');
  const old = readFileSync(file);
  await open().announce(second);
  const current = readFileSync(file);
  writeFileSync(file, old);
  assert.throws(open, /AUTHORITY_MISMATCH/);
  writeFileSync(file, current.toString().replace('ANNOUNCED', 'ACCEPTED'));
  assert.throws(open);
  rmSync(file);
  assert.throws(open, /MISSING_PUBLICATION_STORE/);
  writeFileSync(file, current);
  rmSync(witnessPath(dir), { recursive: true });
  assert.throws(open, /MISSING_PUBLICATION_STORE/);
});

test('SIGKILL during staging leaves only a restricted result, never a successful audit', async t => {
  const { worker, root, open, out, before } = await fixture(t);
  worker('publish');
  worker('stage', 'DURING_STAGE');
  const state = worker('inspect');
  assert.equal(state.audit.at(-1).type, 'STAGING_STARTED');
  const partial = JSON.parse(readFileSync(join(root, 'partial', 'reconciled.json')));
  assert(partial.data.recoveryHold);
  await assert.rejects(open().recover(before.receipt, out), /STALE_RECEIPT/);
  await open().recover(state.receipt, out);
  assert.equal(worker('inspect').audit.at(-1).type, 'STAGE_VERIFIED');
});

test('separately retained tip detects matched rollback of journal and witness', async t => {
  const { dir, open, before, second } = await fixture(t);
  const journal = join(dir, 'catalog.json');
  const mirror = join(witnessPath(dir), 'head.json');
  const accepted = readFileSync(journal);
  await open().announce(second);
  const minimum = open().inspect().watermark;
  assert.equal(openPublication(dir, actor, { minimum: before.watermark }).inspect().status, 'ANNOUNCED');
  await open().resume();
  assert.equal(openPublication(dir, actor, { minimum }).inspect().status, 'ACCEPTED');
  for (const path of [journal, mirror]) writeFileSync(path, accepted);
  assert.throws(() => openPublication(dir, actor, { minimum }), /PUBLICATION_ROLLBACK/);
});
