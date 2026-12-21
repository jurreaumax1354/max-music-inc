import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { parseSnapshot, serialize } from '../admin/storage.js';
import { roles } from '../admin/staff.js';
import { approved } from '../catalog/rights.js';
import { checksum } from '../media/wave.js';
import { gap, hash, projection, requireState, seal } from './ledger.js';
import { verifyMedia } from './media.js';
import { operator, verifyCheckpoint } from './checkpoint.js';

function compareStaff(base, head, events, changes) {
  const expected = new Map(base.staff.map(u => [u.name, { ...u }]));
  for (const event of events.filter(e => e.type === 'staff_changed')) {
    const old = expected.get(event.name);
    const type = event.role === 'disabled' ? 'STAFF_SUSPENDED' :
      !old ? 'STAFF_CREATED' : event.role === 'Auditor' ? 'ROLE_REDUCED' : 'ROLE_CHANGED';
    changes.push({ type, name: event.name, sequence: event.sequence, from: old?.role, to: event.role });
    expected.set(event.name, { ...old, version: (old?.version ?? 0) + 1, role: event.role });
  }
  for (const user of head.staff) {
    const entry = expected.get(user.name);
    requireState(entry && entry.role === user.role && entry.version === user.version &&
      [...roles, 'disabled'].includes(user.role) &&
      (!entry.hash || (entry.salt === user.salt && entry.hash === user.hash)), 'STAFF_CONFLICT');
    expected.delete(user.name);
  }
  requireState(!expected.size, 'STAFF_REMOVED_WITHOUT_TOMBSTONE');
}

function compareCatalog(base, head, events, changes) {
  const current = new Map(head.releases);
  requireState(current.size === head.releases.length, 'CATALOG_CONFLICT');
  for (const [id, old] of base.releases) {
    const next = current.get(id);
    requireState(next && hash(old.recordings) === hash(next.recordings) &&
      hash(old.tracks) === hash(next.tracks) && (next.revision ?? 0) >= (old.revision ?? 0), 'CATALOG_CONFLICT');
  }
  for (const name of ['submissions', 'keys']) {
    requireState(hash(base[name]) === hash(head[name].slice(0, base[name].length)), 'INGESTION_CONFLICT');
  }
  const oldAssets = new Map((base.assets ?? []).map(a => [a.id, a]));
  for (const asset of head.assets ?? []) {
    const old = oldAssets.get(asset.id);
    if (old) {
      const immutable = ({ integrity, state, ...rest }) => rest;
      requireState(hash(immutable(old)) === hash(immutable(asset)), 'HISTORICAL_MEDIA_CHANGED');
      oldAssets.delete(asset.id);
    } else {
      requireState(events.some(e => e.type === 'media_registered' && e.assetId === asset.id &&
        e.sha256 === asset.sha256 && e.recordingId === asset.recordingId && e.releaseId === asset.releaseId),
      'UNLOGGED_MEDIA');
      changes.push({ type: 'NEW_MEDIA_VERSION', id: asset.id, sha256: asset.sha256 });
    }
  }
  requireState(!oldAssets.size, 'HISTORICAL_MEDIA_REMOVED');
  for (const event of events) {
    if (event.type === 'accepted') {
      const submission = new Map(head.submissions).get(event.submissionId);
      requireState(current.has(submission?.releaseId), 'CATALOG_CONFLICT');
    }
    if (event.type === 'media_registered') {
      requireState(head.assets?.some(a => a.id === event.assetId && a.sha256 === event.sha256),
        'HISTORICAL_MEDIA_REMOVED');
    }
  }
  const selected = new Map(base.releases.flatMap(([, r]) =>
    (r.media ?? []).map(m => [m.recordingId, m.id])));
  for (const e of events) {
    if (e.type === 'media_registered' && !selected.has(e.recordingId)) selected.set(e.recordingId, e.assetId);
    if (['media_replaced', 'media_rollback', 'media_recovered', 'media_restored_new_version'].includes(e.type)) {
      requireState(selected.get(e.recordingId) === e.previousId, 'VERSION_CONFLICT');
      selected.set(e.recordingId, e.assetId);
    }
  }
  for (const [, release] of head.releases) {
    for (const ref of release.media ?? []) {
      requireState(selected.get(ref.recordingId) === ref.id, 'VERSION_CONFLICT');
      selected.delete(ref.recordingId);
    }
  }
  requireState(!selected.size, 'VERSION_CONFLICT');
  verifyMedia(head);
}

function compareRights(base, head, events, changes) {
  const initial = new Map(base.releases);
  for (const [id, release] of head.releases) {
    const old = initial.get(id);
    if (!old) {
      requireState(head.submissions.some(([submissionId, s]) => s.releaseId === id &&
        events.some(e => e.type === 'accepted' && e.submissionId === submissionId)), 'UNLOGGED_RELEASE');
      changes.push({ type: 'NEW_RELEASE', id });
    }
    let state = old?.rightsStatus ?? 'unverified';
    let evidence = old?.evidence;
    let decision = old?.decision;
    for (const event of events.filter(e => e.releaseId === id)) {
      if (event.type === 'expiration_observed') {
        requireState(state === approved, 'RIGHTS_EVIDENCE_CONFLICT');
        state = 'EXPIRED';
      }
      if (event.type === 'review_invalidated') {
        state = 'NOT_SUBMITTED';
        evidence = decision = undefined;
      }
      if (['edit', 'review', 'decide'].includes(event.type)) {
        if (event.type !== 'decide') {
          requireState(![approved, 'PENDING_REVIEW'].includes(state) &&
            event.state === (event.type === 'review' ? 'PENDING_REVIEW' : 'NOT_SUBMITTED'),
          'RIGHTS_EVIDENCE_CONFLICT');
        }
        if (event.type === 'decide') {
          requireState(hash(evidence ?? null) === hash(event.evidence ?? null) &&
            event.decision?.decision === event.state &&
            (event.state === 'REVOKED' ? state === approved : state === 'PENDING_REVIEW'),
          'RIGHTS_EVIDENCE_CONFLICT');
        }
        state = event.state;
        evidence = event.evidence;
        decision = event.decision;
      }
      if (['review','decide','expiration_observed','review_invalidated'].includes(event.type)) {
        changes.push({ type: state === 'REVOKED' ? 'RIGHTS_REVOKED' : 'RIGHTS_CHANGED',
          id, sequence: event.sequence, state, territory: evidence?.territory, usage: evidence?.usage });
      }
    }
    requireState(state === release.rightsStatus && hash(evidence ?? null) === hash(release.evidence ?? null) &&
      hash(decision ?? null) === hash(release.decision ?? null), 'RIGHTS_EVIDENCE_CONFLICT');
    if (state === approved) {
      requireState(decision?.decision === approved && evidence?.releaseId === id &&
        (!decision.media || (decision.evidenceHash === hash(evidence) &&
          hash(decision.media) === hash(evidence.media ?? []))) &&
        hash(evidence.media ?? []) === hash(release.media ?? []), 'RIGHTS_EVIDENCE_CONFLICT');
    }
  }
}

// Use the verified materialized state; audit entries alone omit credentials and original bytes.
export function plan(base, head) {
  requireState(head.ledger?.lineage === base.ledger.lineage, 'LINEAGE_CONFLICT');
  const start = base.audit.length;
  if (head.audit.length < start) gap(head.audit.length + 1, start);
  requireState(hash(head.audit.slice(0, start)) === hash(base.audit), 'HISTORY_FORK');
  const events = head.audit.slice(start);
  const changes = [];
  compareStaff(base, head, events, changes);
  compareCatalog(base, head, events, changes);
  compareRights(base, head, events, changes);
  requireState(!head.recoveryHold && head.audit.at(-1).projection === projection(head), 'PROJECTION_CONFLICT');
  return { changes, events: events.map(({ sequence, type, actor, at, releaseId, assetId, submissionId }) =>
    ({ sequence, type, actor, at, releaseId, assetId, submissionId })) };
}

function restrict(data, report) {
  const today = report.at.slice(0, 10);
  const start = data.audit.length;
  for (const user of data.staff) user.version++;
  for (const [id, release] of data.releases) {
    if (release.rightsStatus !== approved) continue;
    release.rightsStatus = release.evidence.until <= today ? 'EXPIRED' : 'NEEDS_EVIDENCE';
    report.changes.push({ id, type: 'APPROVAL_HELD', state: release.rightsStatus });
    release.revision++;
    data.audit.push({ actor: report.actor, type: 'recovery_hold', at: report.at, releaseId: id,
      state: release.rightsStatus, decision: release.decision, evidence: release.evidence });
    delete release.decision;
  }
  data.recoveryHold = report.runId;
  data.audit.push({ actor: report.actor, at: report.at, type: 'reconciliation_staged',
    runId: report.runId, checkpointId: report.checkpointId, source: report.headPin, sessionsInvalidated: true });
  seal(data, start);
}

function prepare(bundle, pin, witness, headPin, report) {
  const { manifest, data } = verifyCheckpoint(bundle, pin);
  report.checkpointId = manifest.id;
  report.checkpointPin = pin;
  report.baseSequence = manifest.sequence;
  requireState(!existsSync(join(witness, 'pending')), 'INTERRUPTED_COMMIT');
  const bytes = readFileSync(join(witness, 'head.json'));
  report.headPin = checksum(bytes);
  requireState(report.headPin === headPin, 'STALE_OR_UNVERIFIED_HEAD');
  const head = parseSnapshot(bytes);
  report.headSequence = head.audit.length;
  Object.assign(report, plan(data, head));
  restrict(head, report);
  const staged = serialize(head);
  requireState(!existsSync(join(witness, 'pending')) &&
    checksum(readFileSync(join(witness, 'head.json'))) === headPin, 'HEAD_MOVED');
  report.resultSha256 = checksum(staged);
  report.status = 'RESTRICTED';
  return staged;
}

export function verifyStage(bundle, pin, witness, headPin, destination, reportPin) {
  const bytes = readFileSync(join(destination, 'report.json'));
  requireState(checksum(bytes) === reportPin, 'REPORT_PIN_MISMATCH');
  const report = JSON.parse(bytes);
  const { runId, at, actor } = report;
  requireState(report.status === 'RESTRICTED' && runId && new Date(at).toISOString() === at,
    'INVALID_REPORT');
  const expected = { runId, actor: operator(actor), at, status: 'BLOCKED' };
  const staged = readFileSync(join(destination, 'reconciled.json'));
  const rebuilt = prepare(bundle, pin, witness, headPin, expected);
  requireState(hash(report) === hash(expected) && staged.equals(Buffer.from(rebuilt)), 'STAGE_MISMATCH');
  return { runId, status: 'VERIFIED_RESTRICTED', headSequence: expected.headSequence };
}

export function reconcile(bundle, pin, witness, headPin, destination, actor) {
  operator(actor);
  mkdirSync(destination, { mode: 0o700 });
  const report = { runId: randomUUID(), actor, at: new Date().toISOString(), status: 'BLOCKED' };
  const write = (name, contents) => writeFileSync(join(destination, name), contents,
    { mode: 0o600, flag: 'wx', flush: true });
  try {
    const staged = prepare(bundle, pin, witness, headPin, report);
    write('reconciled.json', staged);
  } catch (error) {
    report.status = 'BLOCKED';
    delete report.resultSha256;
    if (error.range) report.range = error.range;
    report.conflict = error.code === 'ENOENT' ? 'MISSING_AUTHORITY' :
      /^[A-Z_]+$/.test(error.message) ? error.message : 'INVALID_RECOVERY_INPUT';
  }
  write('report.json', JSON.stringify(report, null, 2));
  return report;
}
