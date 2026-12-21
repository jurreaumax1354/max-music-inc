import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync, renameSync, rmSync, statSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { hash, projection, requireState, seal, verifyLedger } from '../recovery/ledger.js';

import { checksum as digest } from '../media/wave.js';

export function serialize(data) {
  const body = JSON.stringify(data);
  return '{"checksum":"' + digest(body) + '","data":' + body + '}';
}

export function parseSnapshot(contents) {
  const { data, checksum } = JSON.parse(contents);
  if (checksum !== hash(data)) throw new Error('Invalid catalog snapshot');
  return validateShape(data);
}

function validateShape(data) {
  if (data.version !== 1 ||
      !['staff', 'audit', 'submissions', 'keys', 'releases'].every(k => Array.isArray(data[k])) ||
      data.releases.some(([id, r]) => r.id !== id || r.state !== 'restricted' || r.distributionReady !== false)) {
    throw new Error('Invalid catalog snapshot');
  }
  if (data.ledger) verifyLedger(data);
  return data;
}

function atomic(file, contents) {
  const temp = file + '.' + randomUUID();
  try {
    writeFileSync(temp, contents, { mode: 0o600, flag: 'wx', flush: true });
    renameSync(temp, file);
  } finally {
    rmSync(temp, { force: true });
  }
}

export const witnessPath = directory => resolve(directory) + '.authority';

export function openStorage(directory, { reuseCatalog = false, reuseLedgerReads = false } = {}) {
  const file = join(directory, 'catalog.json');
  const lock = join(directory, 'writing');
  const witness = witnessPath(directory);
  const head = join(witness, 'head.json');
  const pending = join(witness, 'pending');
  // Cache only the last verified snapshot. Compare every byte, never mtime.
  // Clone the mutable metadata, sharing only immutable original strings.
  let cached;
  function copy(data) {
    if (data.ledger) return structuredClone(data);
    return { ...structuredClone({ ...data, originals:null }), originals: { ...data.originals } };
  }
  function remember(bytes, data) {
    if (reuseCatalog && !data.ledger && !data.recoveryHold && data.originals &&
        !Array.isArray(data.originals) && typeof data.originals === 'object' &&
        Object.values(data.originals).every(v => typeof v === 'string')) {
      cached = { bytes, data: copy(data) };
    }
  }
  function checkHead(bytes) {
    requireState(!(statSync(witness).mode & 0o077) && !existsSync(pending) &&
      readFileSync(head).equals(bytes) && !existsSync(pending), 'AUTHORITY_MISMATCH');
  }
  function load(readOnly = false) {
    const bytes = readFileSync(file);
    if (cached && bytes.equals(cached.bytes)) {
      if (cached.data.ledger && readOnly) {
        checkHead(bytes);
        return copy(cached.data);
      }
      if (!cached.data.ledger && !existsSync(witness)) return copy(cached.data);
    }
    const contents = bytes.toString('utf8');
    const data = parseSnapshot(contents);
    requireState(!data.recoveryHold, 'RECOVERY_HOLD');
    if (data.ledger || existsSync(witness)) {
      requireState(data.ledger && data.audit.at(-1)?.projection === projection(data), 'AUTHORITY_MISMATCH');
      checkHead(bytes);
      if (reuseLedgerReads && readOnly) cached = { bytes, data: copy(data) };
    }
    remember(bytes, data);
    return data;
  }
  if (!existsSync(directory)) {
    requireState(!existsSync(witness), 'MISSING_LIVE_STORE');
    requireState(mkdirSync(directory, { recursive: true, mode: 0o700 }), 'CONCURRENT_CREATION');
    atomic(file, serialize({ version: 1, staff: [], audit: [], submissions: [], keys: [], releases: [] }));
  }
  if (statSync(directory).mode & 0o077) throw new Error('Private directory required');
  load();
  const transaction = (operation) => {
    mkdirSync(lock);
    try {
      const data = load();
      const before = data.ledger && hash(data);
      const count = data.audit.length;
      const prefix = before && hash(data.audit);
      const result = operation(data);
      if (!data.ledger) {
        requireState(!before, 'MISSING_LEDGER');
        const payload = Buffer.from(serialize(data));
        // The digest was computed on these exact JSON bytes above.
        const next = reuseCatalog && validateShape(JSON.parse(payload).data);
        atomic(file, payload);
        if (next) remember(payload, next);
        return result;
      }
      if (before === hash(data)) return result;
      requireState(data.audit.length > count && (!before || prefix === hash(data.audit.slice(0, count))),
        'UNLOGGED_MUTATION');
      seal(data, count);
      verifyLedger(data);
      const contents = serialize(data);
      if (!before) mkdirSync(witness, { mode: 0o700 });
      commitWitness(directory, contents, hash(data));
      return result;
    } finally {
      rmSync(lock, { recursive: true });
    }
  };
  // Read the same verified snapshot without writing or taking the writer lock.
  transaction.read = project => {
    requireState(!existsSync(lock), 'WRITER_ACTIVE');
    return project(load(true));
  };
  return transaction;
}

export function commitWitness(directory, contents, digest) {
  const witness = witnessPath(directory);
  const pending = join(witness, 'pending');
  const head = join(witness, 'head.json');
  const file = join(directory, 'catalog.json');
  // A crash between replacements leaves a fence, never a silently accepted older head.
  writeFileSync(pending, digest, { mode: 0o600, flag: 'wx', flush: true });
  atomic(head, contents);
  atomic(file, contents);
  rmSync(pending);
}
