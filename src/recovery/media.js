import { matchesVersion, verifiedPreview } from '../media/versions.js';

export function verifyMedia(data) {
  const assets = data.assets ?? [];
  const ids = new Set(assets.map(a => a.id));
  if (ids.size !== assets.length || Object.keys(data.originals ?? {}).length !== ids.size) throw new Error('MEDIA_INTEGRITY');
  for (const asset of assets) {
    const release = data.releases.find(([id]) => id === asset.releaseId)?.[1];
    if (!release?.recordings.some(r => r.id === asset.recordingId) ||
        !release.tracks.some(t => t.recordingId === asset.recordingId) ||
        release.media?.filter(m => m.recordingId === asset.recordingId).length !== 1 ||
        !matchesVersion(asset, asset) || !verifiedPreview(data, asset)) throw new Error('MEDIA_INTEGRITY');
  }
  for (const [id, release] of data.releases) {
    for (const ref of release.media ?? []) {
      if (!assets.some(a => a.releaseId === id && matchesVersion(ref, a))) throw new Error('MEDIA_INTEGRITY');
    }
  }
  return assets;
}
