import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { lab } from '../support/simulated-custody.js';
import { openStorage, witnessPath } from '../src/admin/storage.js';
import { createCheckpoint } from '../src/recovery/checkpoint.js';
import { capture } from '../src/recovery/custody.js';
import { checksum } from '../src/media/wave.js';

function setup(t) {
  const root = mkdtempSync(join(tmpdir(), 'test-vault-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const dir = join(root, 'live');
  openStorage(dir);
  const next = name => {
    const path = join(root, name);
    const pin = checksum(readFileSync(join(dir, 'catalog.json')));
    const cp = createCheckpoint(dir, pin, path, 'test-admin');
    return capture(path, cp.pin, witnessPath(dir), checksum(readFileSync(join(dir, 'catalog.json'))));
  };
  const input = next('first');
  const env = lab();
  const out = join(root, 'result');
  const recover = (receipt, expected = input.identity) => env.client.recover(receipt, expected, out, 'test-review');
  const enroll = async (source = input) => {
    const receipt = await env.client.deposit(source);
    env.publish(receipt, source.identity);
    return receipt;
  };
  return { ...env, next, input, recover, enroll, out };
}

test('acknowledged deposit is simulated, idempotent and refuses conflicting receipts', async t => {
  const { client, input, enroll, faults } = setup(t);
  const receipt = await enroll();
  assert.equal(receipt.mode, 'SIMULATED');
  assert.deepEqual(await client.deposit(input), receipt);
  faults.receipt = r => ({ ...r, receivedAt: r.receivedAt - 1 });
  await assert.rejects(client.deposit(input), /RECEIPT_CONFLICT/);
  assert.deepEqual(client.history().map(e => e.outcome), ['OK', 'OK', 'FAILED']);
});

test('missing acknowledgement and shared administrative boundary fail closed', async t => {
  const { client, faults, input, policy } = setup(t);
  faults.receipt = () => null;
  await assert.rejects(client.deposit(input), /NO_ACK/);
  delete faults.receipt;
  policy.storageAdmin = policy.applicationAdmin;
  await assert.rejects(client.deposit(input), /RECEIPT_CONFLICT/);
});

test('altered stored bytes and disagreeing local pins prevent retrieval', async t => {
  const { enroll, recover, damage, input, out } = setup(t);
  const receipt = await enroll();
  await assert.rejects(recover(receipt, { ...input.identity, digest: 'other' }), /RECEIPT_CONFLICT/);
  damage(receipt.objectId);
  await assert.rejects(recover(receipt), /STORAGE_CONFLICT/);
  assert(!existsSync(out));
});

test('old checkpoint replay and anchor rollback are rejected', async t => {
  const { input, next, enroll, recover, publish, publicationHistory, out } = setup(t);
  const old = await enroll();
  await enroll(next('second'));
  assert.throws(() => publish(old, input.identity), /ROLLBACK/);
  assert.deepEqual(publicationHistory().map(e => e.outcome), ['OK', 'OK', 'FAILED']);
  await assert.rejects(recover(old), /STALE/);
  assert(!existsSync(out));
});

test('expired, revoked, replayed, incorrectly signed or unknown attestations cannot stage', async t => {
  const { faults, anchor, enroll, recover, out } = setup(t);
  const receipt = await enroll();
  for (const [fault, reason] of [
    [{ age: 90_000 }, /INVALID_ATTESTATION/],
    [{ statement: { revoked: true } }, /INVALID_ATTESTATION/],
    [{ statement: { authority: 'unknown' } }, /UNKNOWN_AUTHORITY/],
    [{ statement: { keyVersion: 99 } }, /KEY_UNAVAILABLE/],
    [{ invalid: true }, /INVALID_SIGNATURE/],
    [{ unavailable: true }, /AUTHORITY_UNAVAILABLE/],
  ]) {
    Object.assign(faults, fault);
    await assert.rejects(recover(receipt), reason);
    for (const key of Object.keys(fault)) delete faults[key];
  }
  const replay = anchor.latest(receipt.identity.lineage, 'prior-nonce');
  anchor.latest = () => replay;
  await assert.rejects(recover(receipt), /INVALID_ATTESTATION/);
  assert(!existsSync(out));
});

test('revoked and missing keys deny recovery', async t => {
  const { policy, recover, enroll, out } = setup(t);
  const receipt = await enroll();
  policy.keys.get(1).active = false;
  await assert.rejects(recover(receipt), /KEY_UNAVAILABLE/);
  policy.keys.clear();
  await assert.rejects(recover(receipt), /KEY_UNAVAILABLE/);
  assert(!existsSync(out));
});

test('retrieval failure is audited and authority loss after retrieval stops staging', async t => {
  const { faults, anchor, client, recover, enroll, out } = setup(t);
  const receipt = await enroll();
  faults.offline = true;
  await assert.rejects(recover(receipt), /RETRIEVAL_FAILED/);
  assert.equal(client.history().at(-1).outcome, 'FAILED');
  faults.offline = false;
  const latest = anchor.latest;
  anchor.latest = (...args) => {
    const response = latest(...args);
    faults.unavailable = true;
    return response;
  };
  await assert.rejects(recover(receipt), /AUTHORITY_UNAVAILABLE/);
  assert(!existsSync(out));
});

test('announced update fences prior authority through missing acknowledgement and conflicting retries', async t => {
  const { input, next, enroll, recover, announce, publish, faults, publicationHistory, out } = setup(t);
  const first = await enroll();
  const second = next('pending');
  announce(second.identity);
  announce(second.identity);
  faults.receipt = () => null;
  await assert.rejects(enroll(second), /NO_ACK/);
  await assert.rejects(recover(first), /AUTHORITY_UNAVAILABLE/);
  assert.throws(() => publish(first, input.identity), /PUBLICATION_PENDING/);
  assert.throws(() => announce({ ...second.identity, digest: 'different' }), /ANNOUNCEMENT_CONFLICT/);
  assert.throws(() => publish(first, second.identity), /UNVERIFIED_RECEIPT/);
  await assert.rejects(recover(first), /AUTHORITY_UNAVAILABLE/);
  assert(!existsSync(out));
  delete faults.receipt;
  const latest = await enroll(second);
  await assert.rejects(recover(first), /STALE/);
  assert.equal((await recover(latest, second.identity)).status, 'SIMULATED_RESTRICTED_STAGE');
  assert.equal(publicationHistory().filter(e => e.outcome === 'FAILED').length, 3);
});
