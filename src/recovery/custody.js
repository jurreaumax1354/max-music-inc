// Local drill only. No provider credentials, network transport or activation path.
import { randomUUID, verify } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { parseSnapshot } from '../admin/storage.js';
import { checksum } from '../media/wave.js';
import { verifyCheckpoint } from './checkpoint.js';
import { hash, requireState } from './ledger.js';
import { plan, reconcile, verifyStage } from './reconcile.js';

const mode = 'SIMULATED';
const ttl = 60_000;

export function capture(bundle, pin, witness, headPin) {
  const { data, manifest } = verifyCheckpoint(bundle, pin);
  const checkpoint = readFileSync(bundle, 'utf8');
  const snapshot = readFileSync(join(witness, 'head.json'), 'utf8');
  requireState(!existsSync(join(witness, 'pending')) && checksum(checkpoint) === pin &&
    checksum(snapshot) === headPin, 'SOURCE_MISMATCH');
  const head = parseSnapshot(snapshot);
  plan(data, head);
  requireState(head.audit.findLast(e => e.type === 'checkpoint').id === manifest.id, 'OLD_CHECKPOINT');
  const bytes = Buffer.from(JSON.stringify({ checkpoint, snapshot }));
  const { lineage, id, sequence, createdAt } = manifest;
  const identity = {
    mode, lineage, checkpointId: id, checkpointPin: pin, sequence, createdAt,
    headPin, position: head.ledger.sequence, digest: checksum(bytes),
  };
  return { identity, bytes };
}

function checkReceipt(receipt, identity, policy, now) {
  requireState(receipt?.mode === mode && receipt.acknowledged === true, 'NO_ACK');
  requireState(receipt.destination === policy.destination && receipt.admin === policy.storageAdmin &&
    receipt.admin !== policy.applicationAdmin && receipt.objectId === identity.digest &&
    receipt.retention === 'NO_DELETE' && Number.isSafeInteger(receipt.receivedAt) &&
    receipt.receivedAt >= Date.parse(identity.createdAt) &&
    receipt.receivedAt <= now && hash(receipt.identity) === hash(identity), 'RECEIPT_CONFLICT');
}

export async function authenticate(anchor, policy, receipt) {
  const challenge = randomUUID();
  const response = await anchor.latest(receipt.identity.lineage, challenge);
  requireState(response?.statement, 'AUTHORITY_UNAVAILABLE');
  const { statement, signature } = response;
  requireState(statement.mode === mode && statement.authority === policy.authority, 'UNKNOWN_AUTHORITY');
  const key = policy.keys.get(statement.keyVersion);
  requireState(key?.active === true && key.publicKey?.asymmetricKeyType === 'ed25519', 'KEY_UNAVAILABLE');
  requireState(verify(null, Buffer.from(JSON.stringify(statement)), key.publicKey, signature), 'INVALID_SIGNATURE');
  const now = Date.now();
  requireState(statement.challenge === challenge && statement.revoked === false &&
    Number.isSafeInteger(statement.issued) && statement.issued <= now && Number.isSafeInteger(statement.expires) &&
    statement.expires > now &&
    statement.expires <= statement.issued + ttl, 'INVALID_ATTESTATION');
  requireState(statement.receiptHash === hash(receipt) &&
    hash(statement.identity) === hash(receipt.identity), 'STALE_OR_CONFLICTING_AUTHORITY');
  return { authority: statement.authority, keyVersion: statement.keyVersion,
    issued: statement.issued, expires: statement.expires, statementHash: hash(statement) };
}

// Ports: audited storage.put/inspect/get, separately administered anchor.latest.
// Publishing authority is deliberately not a permission of the recovery client.
export function simulation({ storage, anchor, policy, onStaged }) {
  const receipts = new Map();
  const audit = [];
  async function attempt(operation, id, fn) {
    const event = { mode, sequence: audit.length + 1, operation, id, destination: policy.destination,
      at: Date.now(), outcome: 'FAILED' };
    audit.push(event);
    const value = await fn();
    event.outcome = 'OK';
    return value;
  }
  return {
    history: () => structuredClone(audit),
    async deposit({ identity, bytes }) {
      const id = identity.digest;
      return attempt('deposit', id, async () => {
        requireState(identity.mode === mode && checksum(bytes) === id, 'DIGEST_MISMATCH');
        const receipt = structuredClone(await storage.put(structuredClone(identity), Buffer.from(bytes)));
        checkReceipt(receipt, identity, policy, Date.now());
        requireState(!receipts.has(id) || receipts.get(id) === hash(receipt), 'RECEIPT_CONFLICT');
        receipts.set(id, hash(receipt));
        return receipt;
      });
    },
    async recover(receipt, expected, destination, actor) {
      receipt = structuredClone(receipt);
      const id = receipt?.objectId;
      return attempt('restricted_drill', id, async () => {
        checkReceipt(receipt, expected, policy, Date.now());
        const check = () => attempt('attest', id, () => authenticate(anchor, policy, receipt));
        await check();
        await attempt('inspect', id, async () => {
          const inspection = await storage.inspect(id);
          requireState(inspection?.digest === id && inspection.receiptHash === hash(receipt), 'STORAGE_CONFLICT');
        });
        const bytes = await attempt('retrieve', id, async () => {
          const content = await storage.get(id);
          requireState(Buffer.isBuffer(content) && checksum(content) === id, 'RETRIEVAL_MISMATCH');
          return content;
        });
        return withVerifiedObject(bytes, receipt.identity, async (file, dir) => {
          const { checkpointPin, headPin } = receipt.identity;
          await check();
          const report = reconcile(file, checkpointPin, dir, headPin, destination, actor);
          requireState(report.status === 'RESTRICTED', 'RECONCILIATION_BLOCKED');
          onStaged?.();
          const reportPin = checksum(readFileSync(join(destination, 'report.json')));
          const result = verifyStage(file, checkpointPin, dir, headPin, destination, reportPin);
          return { mode, status: 'SIMULATED_RESTRICTED_STAGE', runId: result.runId, reportPin,
            independentCustody: false, externalFreshness: false, restored: false };
        });
      });
    },
  };
}

export async function withVerifiedObject(bytes, identity, operation) {
  const { checkpoint, snapshot } = JSON.parse(bytes);
  const dir = mkdtempSync(join(tmpdir(), 'simulated-custody-'));
  try {
    const file = join(dir, 'checkpoint');
    writeFileSync(file, checkpoint, { mode: 0o600 });
    writeFileSync(join(dir, 'head.json'), snapshot, { mode: 0o600 });
    const { checkpointPin, headPin } = identity;
    const actual = capture(file, checkpointPin, dir, headPin);
    requireState(hash(actual.identity) === hash(identity), 'IDENTITY_CONFLICT');
    return await operation(file, dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
