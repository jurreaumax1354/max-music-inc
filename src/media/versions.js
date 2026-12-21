import { checksum, renderPreview } from './wave.js';

// WP006 UUIDs already identify one original. Never allocate a second ID on read.
export function matchesVersion(ref, asset) {
  return ref.id === asset.id && (ref.versionId ?? ref.id) === asset.id &&
    (asset.versionId ?? asset.id) === asset.id &&
    ref.recordingId === asset.recordingId && ref.sha256 === asset.sha256;
}

export function verifiedPreview(data, asset) {
  const encoded = data.originals?.[asset.id];
  if (typeof encoded !== 'string') return null;
  const bytes = Buffer.from(encoded, 'base64');
  if (bytes.length !== asset.size || checksum(bytes) !== asset.sha256) return null;
  const output = renderPreview(bytes, asset.peak);
  return checksum(output) === asset.previewHash ? output : null;
}

export function canApprove(data, release) {
  const current = release.media ?? [];
  const reviewed = release.evidence?.media ?? [];
  return current.length === reviewed.length && current.every(ref => {
    const asset = data.assets?.find(a => a.id === ref.id);
    return asset && asset.releaseId === release.id && asset.integrity === 'verified' &&
      asset.state === 'ready' && matchesVersion(ref, asset) &&
      reviewed.some(m => matchesVersion(m, asset)) && verifiedPreview(data, asset);
  });
}

export function activate(release, asset, actor, reason, operation, audit) {
  const index = release.media.findIndex(m => m.recordingId === asset.recordingId);
  const previous = release.media[index];
  audit('review_invalidated', {
    releaseId: release.id, revision: release.revision, state: release.rightsStatus,
    evidence: release.evidence, decision: release.decision, reason,
  });
  release.media[index] = {
    id: asset.id, versionId: asset.id, recordingId: asset.recordingId,
    sha256: asset.sha256, actor: asset.actor, activatedBy: actor,
  };
  release.revision++;
  release.rightsStatus = 'NOT_SUBMITTED';
  delete release.decision;
  delete release.evidence;
  delete release.submittedBy;
  audit(operation, {
    releaseId: release.id, recordingId: asset.recordingId, previousId: previous.id,
    assetId: asset.id, sha256: asset.sha256, revision: release.revision, reason,
  });
}
