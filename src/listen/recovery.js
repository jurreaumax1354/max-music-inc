import { createPublicKey, randomUUID, verify } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { commitWitness, openStorage, parseSnapshot, serialize, witnessPath } from '../admin/storage.js';
import { hash, projection, requireState, seal, verifyLedger } from '../recovery/ledger.js';
import { exportAccount, validate } from './continuity.js';

const checkpoint = 'listener_snapshot';
const record = (type, fields) => ({ type, actor:'local-recovery', at:new Date().toISOString(), ...fields });

// The enrolled public key belongs to an offline operator, not to a listener session.
export function snapshot(directory, publicKey) {
  const key = createPublicKey(publicKey);
  requireState(key.asymmetricKeyType === 'ed25519', 'INVALID_OPERATOR');
  const pem = key.export({ type:'spki', format:'pem' });
  return openStorage(directory)(data => {
    validate(data);
    const enrolled = data.audit.find(e => e.type === checkpoint);
    requireState(data.ledger && (!enrolled || enrolled.key === pem), 'INVALID_OPERATOR');
    const copy = { id:randomUUID(), lineage:data.ledger.lineage, sequence:data.audit.length+1,
      listeners:data.listeners.map(exportAccount) };
    data.audit.push(record(checkpoint, { key:pem, digest:hash(copy) }));
    return copy;
  });
}

function plan(directory, copy) {
  const witness = witnessPath(directory);
  const file = join(directory, 'catalog.json');
  requireState(!(statSync(directory).mode & 0o077) && !(statSync(witness).mode & 0o077) &&
    !existsSync(join(witness, 'pending')), 'UNSAFE_STORE');
  const contents = readFileSync(join(witness, 'head.json'), 'utf8');
  const data = parseSnapshot(contents);
  validate(data);
  requireState(data.ledger && data.audit.at(-1)?.projection === projection(data), 'INVALID_HEAD');
  // An intact but different live file can be newer than the witness. Never discard it.
  if (existsSync(file)) requireState(readFileSync(file,'utf8') === contents, 'LIVE_CONFLICT');
  const entry = data.audit[copy.sequence-1];
  const key = data.audit.find(e => e.type === checkpoint)?.key;
  requireState(entry?.type === checkpoint && entry.key === key && entry.sequence === copy.sequence &&
    copy.lineage === data.ledger.lineage && entry.digest === hash(copy), 'SNAPSHOT_CONFLICT');
  const request = { purpose:'listener-recovery-v1', digest:entry.digest, head:data.ledger.tip,
    sequence:data.ledger.sequence, later:data.ledger.sequence-copy.sequence, missing:!existsSync(file) };
  return { request, key, data };
}

export function stage(directory, copy) {
  requireState(!existsSync(join(directory,'writing')), 'WRITER_ACTIVE');
  return plan(directory, copy).request;
}

// Offline only. A stale checkpoint proves ancestry; the latest complete witness
// supplies the reconciled state. No credentials or access grants are imported.
export function recover(directory, copy, signature) {
  const lock = join(directory,'writing');
  mkdirSync(lock);
  try {
    const { request, key, data } = plan(directory, copy);
    requireState(verify(null, Buffer.from(JSON.stringify(request)), key, signature), 'APPROVAL_REQUIRED');
    const operation = randomUUID();
    const start = data.audit.length;
    data.audit.push(record('listener_recovered', { operation, ...request }));
    seal(data, start);
    verifyLedger(data);
    commitWitness(directory, serialize(data), hash(data));
    return { operation, later:request.later, sequence:data.ledger.sequence };
  } finally { rmdirSync(lock); }
}
