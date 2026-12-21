import { generateKeyPairSync, sign } from 'node:crypto';
import { checksum } from '../src/media/wave.js';
import { hash, requireState } from '../src/recovery/ledger.js';
import { simulation } from '../src/recovery/custody.js';

// Ephemeral test doubles. Fault injection is only exposed to the test harness.
export function checkAdvance(prior, trusted) {
  const { lineage, position, sequence } = trusted;
  requireState(trusted.mode === 'SIMULATED' && lineage && Number.isSafeInteger(position) &&
    Number.isSafeInteger(sequence) && position >= sequence && sequence > 0 &&
    (!prior || (prior.lineage === lineage && position > prior.position && sequence >= prior.sequence &&
      (sequence !== prior.sequence || trusted.checkpointPin === prior.checkpointPin))), 'ROLLBACK');
}

export function lab({ stored, onStored, onStaged } = {}) {
  const objects = new Map();
  if (stored) objects.set(stored.receipt.objectId, stored);
  const current = new Map();
  const pending = new Map();
  const faults = {};
  const policy = {
    destination: 'simulation-vault', storageAdmin: 'vault-team', applicationAdmin: 'app-team',
    authority: 'simulation-anchor', keys: new Map(),
  };
  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  policy.keys.set(1, { publicKey, active: true });
  const storage = {
    put(identity, bytes) {
      const id = checksum(bytes);
      requireState(id === identity.digest, 'INVALID_CONTENT');
      if (!objects.has(id)) {
        const receipt = {
          mode: 'SIMULATED', acknowledged: true, destination: policy.destination, admin: policy.storageAdmin,
          objectId: id, identity, receivedAt: Date.now(), retention: 'NO_DELETE',
        };
        objects.set(id, { receipt, bytes: Buffer.from(bytes) });
        onStored?.(structuredClone(receipt));
      }
      const receipt = structuredClone(objects.get(id).receipt);
      return faults.receipt ? faults.receipt(receipt) : receipt;
    },
    inspect(id) {
      const { receipt, bytes } = objects.get(id);
      return { digest: checksum(bytes), receiptHash: hash(receipt) };
    },
    get(id) {
      if (faults.offline) throw new Error('RETRIEVAL_FAILED');
      return Buffer.from(objects.get(id).bytes);
    },
  };
  const anchor = {
    latest(lineage, challenge) {
      if (faults.unavailable || pending.has(lineage)) return null;
      const receipt = current.get(lineage);
      if (!receipt) return null;
      const issued = Date.now() - (faults.age ?? 0);
      const statement = {
        mode: 'SIMULATED', authority: policy.authority, keyVersion: 1, issued, expires: issued + 60_000,
        challenge, revoked: false, identity: structuredClone(receipt.identity), receiptHash: hash(receipt),
        ...faults.statement,
      };
      faults.duringTrust?.();
      const signature = sign(null, Buffer.from(JSON.stringify(statement)), privateKey);
      if (faults.invalid) signature[0] ^= 1;
      return { statement, signature };
    },
  };
  const client = simulation({ storage, anchor, policy, onStaged });
  // Separate synthetic administrator checks the trusted source before advancing the anchor.
  const publications = [];
  function record(operation, trusted, action) {
    const entry = { mode: 'SIMULATED', at: Date.now(), operation,
      digest: trusted.digest, position: trusted.position, outcome: 'FAILED' };
    publications.push(entry);
    action();
    entry.outcome = 'OK';
  }
  function announce(trusted) {
    record('announce', trusted, () => {
      const { lineage, position } = trusted;
      const prior = current.get(lineage);
      requireState(prior && Number.isSafeInteger(position) && position > prior.identity.position, 'ROLLBACK');
      requireState(!pending.has(lineage) || pending.get(lineage) === hash(trusted), 'ANNOUNCEMENT_CONFLICT');
      pending.set(lineage, hash(trusted));
    });
  }
  function publish(receipt, trusted) {
    record('publish', trusted, () => {
      const expected = pending.get(trusted.lineage);
      requireState(!expected || expected === hash(trusted), 'PUBLICATION_PENDING');
      advance(receipt, trusted);
      pending.delete(trusted.lineage);
    });
  }
  function advance(receipt, trusted) {
    const { lineage } = trusted;
    const prior = current.get(lineage);
    const object = objects.get(trusted.digest);
    requireState(object && checksum(object.bytes) === trusted.digest &&
      hash(receipt) === hash(object.receipt) && hash(receipt.identity) === hash(trusted), 'UNVERIFIED_RECEIPT');
    if (prior && hash(prior) === hash(receipt)) return;
    checkAdvance(prior?.identity, trusted);
    current.set(lineage, structuredClone(receipt));
  }
  return { client, policy, faults, publish, announce, anchor, publicationHistory: () => structuredClone(publications),
    damage(id) { objects.get(id).bytes[0] ^= 1; } };
}
