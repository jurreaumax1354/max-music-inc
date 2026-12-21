import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { mkdirSync } from 'node:fs';
import { openStorage } from '../src/admin/storage.js';
import { seed } from '../src/listen/fixtures.js';

if (!['development', 'test'].includes(process.env.NODE_ENV ?? 'development')) throw Error('Local only');
const root = resolve(process.env.MAX_MUSIC_LISTENER_DIR || join(homedir(), '.max-music-listener'));
const catalog = join(root, 'catalog');
const library = join(root, 'library');
if (mkdirSync(root, { mode: 0o700, recursive: true })) {
  openStorage(catalog)(seed);
  openStorage(library)(data => { data.listeners = []; });
}
process.env.MAX_MUSIC_DATA_DIR = catalog;
process.env.MAX_MUSIC_LISTENER_DIR = root;
await import('../src/server.js');
