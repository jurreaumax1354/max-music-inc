import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { openStorage, parseSnapshot, serialize } from '../admin/storage.js';
import { checksum } from '../media/wave.js';
import { enroll, hash, projection, requireState } from './ledger.js';
import { verifyMedia } from './media.js';

export function operator(name) {
  requireState(typeof name === 'string' && /^[a-z][a-z0-9-]{2,31}$/.test(name), 'INCOMPLETE_PROVENANCE');
  return name;
}

function describe(data) {
  const { lineage, sequence, tip } = data.ledger;
  const last = data.audit.at(-1);
  requireState(last?.type === 'checkpoint' && last.id && last.lineage === lineage &&
    last.parent === (data.audit.slice(0, -1).findLast(e => e.type === 'checkpoint')?.id ?? null) && Number.isFinite(Date.parse(last.at)), 'INCOMPLETE_PROVENANCE');
  requireState(last.projection === projection(data), 'PROJECTION_CONFLICT');
  return {
    format: 'max-music-local-v1', id: last.id, parent: last.parent, lineage,
    createdAt: last.at, operator: operator(last.actor), sequence, tip,
    snapshotSha256: checksum(serialize(data)), integrity: 'verified',
    staff: data.staff.map(({ name, role, version }) => ({ name, role, version })),
    catalog: data.releases.map(([id, r]) => ({
      id, recordings: r.recordings.map(a => a.id), revision: r.revision ?? 0,
      rights: r.rightsStatus, evidence: hash(r.evidence ?? null),
    })),
    media: verifyMedia(data).map(({ id, recordingId, sha256 }) => ({ id, recordingId, sha256 })),
  };
}

export function createCheckpoint(directory, expected, destination, actor) {
  operator(actor);
  requireState(!existsSync(destination) && existsSync(join(directory, 'catalog.json')), 'INVALID_PATH');
  const transaction = openStorage(directory);
  const data = transaction(state => {
    requireState(checksum(serialize(state)) === expected, 'SOURCE_PIN_MISMATCH');
    verifyMedia(state);
    if (!state.ledger) enroll(state);
    const parent = state.audit.findLast(e => e.type === 'checkpoint')?.id ?? null;
    state.audit.push({
      type: 'checkpoint', actor, at: new Date().toISOString(), id: randomUUID(),
      parent, lineage: state.ledger.lineage,
    });
    return state;
  });
  const manifest = describe(data);
  const contents = JSON.stringify({ manifest, snapshot: serialize(data) });
  writeFileSync(destination, contents, { flag: 'wx', mode: 0o600, flush: true });
  return { id: manifest.id, sequence: manifest.sequence, pin: checksum(contents) };
}

export function verifyCheckpoint(path, pin) {
  const bytes = readFileSync(path);
  requireState(checksum(bytes) === pin, 'CHECKPOINT_PIN_MISMATCH');
  const { manifest, snapshot } = JSON.parse(bytes);
  requireState(manifest?.operator && manifest.lineage && manifest.id && manifest.createdAt &&
    manifest.format === 'max-music-local-v1', 'INCOMPLETE_PROVENANCE');
  const data = parseSnapshot(snapshot);
  requireState(data.ledger && hash(describe(data)) === hash(manifest), 'CHECKPOINT_MISMATCH');
  return { manifest, data };
}
