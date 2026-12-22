import { activate, matchesVersion, verifiedPreview } from './versions.js';
import { randomUUID } from 'node:crypto';
import { approved, matchesScope, pending, status } from '../catalog/rights.js';
import { permits } from '../admin/staff.js';
import { checksum, inspectWave, maxBytes, renderPreview } from './wave.js';

function linked(release, recordingId) {
  return release?.recordings.some(r => r.id === recordingId) &&
    release.tracks.some(track => track.recordingId === recordingId);
}

export function register(data, fields, actor, today, audit, action = 'upload') {
  const releaseId = fields.get('release');
  const recordingId = fields.get('recording');
  const release = data.releases.find(([id]) => id === releaseId)?.[1];
  const target = data.assets?.find(a => a.id === fields.get('version'));
  const current = release?.media?.find(m => m.recordingId === recordingId);
  const reason = fields.get('reason')?.trim();
  const reject = (status, title) => {
    audit('media_rejected', { action, assetId: target?.id, releaseId: release?.id, reason: title });
    return { status, title };
  };
  if (!linked(release, recordingId)) return reject(400, 'Unknown recording association');
  if (action === 'upload') {
    if ([pending, approved].includes(status(release, today))) return reject(409, 'Review is locked');
  } else {
    if (!target || target.recordingId !== recordingId || target.releaseId !== releaseId ||
        !current || fields.get('revision') !== String(release.revision)) {
      return reject(409, 'Unknown version or stale release revision');
    }
    if (!reason || reason.length > 200) return reject(400, 'Provide a reason (up to 200 characters)');
    if (action === 'rollback') {
      if (current.id === target.id || target.integrity !== 'verified' || target.state !== 'ready' ||
          !verifiedPreview(data, target)) return reject(409, 'Choose a verified historical version');
      activate(release, target, actor, reason, 'media_rollback', audit);
      return { location: '/admin#media' };
    }
    if (action === 'replace' && !matchesVersion(current, target)) return reject(409, 'Version is no longer current');
  }
  const file = fields.get('audio');
  if (fields.get('synthetic') !== 'yes' || !file?.bytes || !file.name ||
      file.name.length > 160 || /[\\/\x00-\x1f\x7f]/.test(file.name)) return reject(400, 'Use a named synthetic file');
  const bytes = file.bytes;
  if (bytes.length > maxBytes) return reject(413, 'Maximum file size is 1 MiB');
  let info;
  try { info = inspectWave(bytes); } catch (error) { return reject(422, error.message); }
  const sha256 = checksum(bytes);
  const assets = data.assets ??= [];
  if (action === 'restore' && sha256 === target.sha256) {
    if (verifiedPreview(data, target) && target.integrity === 'verified') return reject(409, 'Original already verified');
    if (bytes.length !== target.size || checksum(renderPreview(bytes, info.peak)) !== target.previewHash) {
      return reject(409, 'Backup does not match processing record');
    }
    (data.originals ??= {})[target.id] = bytes.toString('base64');
    target.state = 'ready';
    target.integrity = 'verified';
    audit('media_restored', { assetId: target.id, releaseId, recordingId, sha256, reason });
    if (current.id === target.id) activate(release, target, actor, reason, 'media_recovered', audit);
    return { location: '/admin#media' };
  }
  if (assets.some(a => a.sha256 === sha256)) return reject(409, 'Identical original already registered');
  if (action === 'upload' && assets.some(a => a.recordingId === recordingId)) {
    return reject(409, 'Recording already registered; use replacement');
  }
  if (assets.length >= 32 || assets.reduce((sum, a) => sum + a.size, bytes.length) > 4 * maxBytes) {
    return reject(413, 'Local media capacity reached');
  }
  const id = randomUUID();
  const asset = {
    id, versionId: id, recordingId, releaseId,
    ...(target && { previousId: current.id, sourceVersionId: target.id, reason, action }),
    filename: file.name, size: bytes.length, sha256, ...info,
    source: 'synthetic', actor, createdAt: new Date().toISOString(),
    integrity: 'verified', state: 'ready',
    processing: 'PCM16 peak ceiling 16384 v1', previewHash: checksum(renderPreview(bytes, info.peak)),
  };
  // Original bytes live in the same atomic snapshot, separate from display metadata.
  (data.originals ??= {})[id] = bytes.toString('base64');
  assets.push(asset);
  if (target) {
    activate(release, asset, actor, reason, action === 'replace' ? 'media_replaced' : 'media_restored_new_version', audit);
  } else {
    (release.media ??= []).push({ id, versionId: id, recordingId, sha256, actor });
    release.revision = (release.revision ?? 0) + 1;
  }
  audit('media_registered', { assetId: id, releaseId, recordingId, sha256 });
  audit('media_validated', { assetId: id, ...info });
  audit('preview_processed', { assetId: id, output: asset.previewHash });
  return { location: '/admin#media' };
}

export function eligibility(asset, release, user, today, territory) {
  if (!permits(user, 'play')) return 'Role does not permit playback';
  return previewRestriction(asset, release, today, territory);
}

// Both staff and synthetic listeners must pass the same media and rights checks.
export function previewRestriction(asset, release, today, territory) {
  if (asset.integrity !== 'verified' || asset.state !== 'ready') return 'Integrity check failed';
  const evidence = release?.evidence;
  const matches = m => matchesVersion(m, asset);
  if (asset.source !== 'synthetic' || !linked(release, asset.recordingId) || release.id !== asset.releaseId ||
      release.state !== 'restricted' || release.distributionReady !== false ||
      release.decision?.decision !== approved || evidence?.releaseId !== release.id ||
      evidence.deficiencies.length || !evidence.recordingIds.includes(asset.recordingId) ||
      release.media?.filter(m => m.recordingId === asset.recordingId).length !== 1 ||
      (release.decision.media && !release.decision.media.some(matches)) ||
      !release.media?.some(matches) || !evidence.media?.some(matches) ||
      !matchesScope(release, territory, 'preview', today)) {
    return 'Requires current preview approval for this recording and checksum in ' + territory;
  }
}

export function byteRange(header, size) {
  if (header === undefined) return [0, size - 1];
  const parts = /^bytes=(\d*)-(\d*)$/.exec(header);
  if (!parts || (!parts[1] && !parts[2])) return;
  const first = parts[1] ? Number(parts[1]) : Math.max(size - Number(parts[2]), 0);
  const last = parts[1] && parts[2] ? Math.min(Number(parts[2]), size - 1) : size - 1;
  if (first <= last) return [first, last];
}

export function playback(data, id, user, today, territory, range, audit) {
  return deliverPreview(data, id, today, territory, range, audit, permits(user, 'play'));
}

export function listenerPreview(data, id, listener, today, territory, range, audit) {
  return deliverPreview(data, id, today, territory, range, audit, listener?.domain === 'listener');
}

function deliverPreview(data, id, today, territory, range, audit, permitted) {
  const asset = data.assets?.find(a => a.id === id);
  const release = data.releases.find(([key]) => key === asset?.releaseId)?.[1];
  const denied = (status, title) => {
    audit('playback_denied', { assetId: asset?.id, reason: title });
    return { status, title };
  };
  if (!asset) return denied(404, 'Unknown asset');
  const reason = permitted ? previewRestriction(asset, release, today, territory) : 'Role does not permit playback';
  if (reason) return denied(403, reason);
  const output = verifiedPreview(data, asset);
  if (!output) {
    asset.integrity = 'failed';
    asset.state = 'quarantined';
    audit('media_quarantined', { assetId: id });
    return denied(409, 'Integrity check failed');
  }
  const bounds = byteRange(range, output.length);
  const headers = { 'Accept-Ranges': 'bytes' };
  if (!bounds) return { ...denied(416, 'Invalid byte range'), headers: { 'Content-Range': 'bytes */' + output.length } };
  const [start, end] = bounds;
  if (range) headers['Content-Range'] = `bytes ${start}-${end}/${output.length}`;
  audit('playback_access', { assetId: id, sha256: asset.sha256, releaseId: release.id, territory, start, end });
  return { status: range ? 206 : 200, headers, audio: output.subarray(start, end + 1) };
}
