import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openStorage } from '../src/admin/storage.js';
import { checksum } from '../src/media/wave.js';

test('offline backup check is read-only and detects digest mismatch and damaged historical bytes', t => {
  const root = mkdtempSync(join(tmpdir(), 'backup-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const transaction = openStorage(join(root, 'private'));
  const file = join(root, 'private/catalog.json');
  const run = digest => spawnSync(process.execPath, ['scripts/check-backup.js', file, digest]).status;
  transaction(data => {
    data.originals = {};
    data.assets = [1, 2].map(n => {
      const id = 'v' + n;
      const bytes = Buffer.from('524946462600000057415645666d74201000000001000100401f0000803e00000200100064617461020000000000', 'hex');
      bytes.writeInt16LE(n, 44);
      data.originals[id] = bytes.toString('base64');
      return { id, releaseId: 'r', recordingId: 't', peak: n, size: bytes.length, sha256: checksum(bytes), previewHash: checksum(bytes) };
    });
    data.releases.push(['r', { id: 'r', state: 'restricted', distributionReady: false, recordings: [{ id: 't' }],
      tracks: [{ recordingId: 't' }], media: [data.assets[1]] }]);
  });
  const original = readFileSync(file);
  assert.equal(run(checksum(original)), 0);
  assert.equal(run('0'.repeat(64)), 1);
  assert.deepEqual(readFileSync(file), original);
  transaction(data => { data.originals.v1 = data.originals.v2; });
  assert.equal(run(checksum(readFileSync(file))), 1);
});
