import { readFileSync } from 'node:fs';
import { parseSnapshot } from '../src/admin/storage.js';
import { checksum } from '../src/media/wave.js';
import { verifyMedia } from '../src/recovery/media.js';

const [file, expected] = process.argv.slice(2);
if (!file || !/^[a-f0-9]{64}$/.test(expected ?? '')) {
  console.error('Usage: node scripts/check-backup.js SNAPSHOT TRUSTED_SHA256');
  process.exitCode = 2;
} else {
  try {
    const bytes = readFileSync(file);
    if (checksum(bytes) !== expected) throw new Error();
    const data = parseSnapshot(bytes);
    const assets = verifyMedia(data);
    console.log('Verified snapshot and media bytes:', assets.length, 'versions. Rights reconciliation still required.');
  } catch {
    console.error('Backup verification failed. Keep offline and inspect the trusted source.');
    process.exitCode = 1;
  }
}
