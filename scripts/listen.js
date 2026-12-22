import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { prepareListener } from '../src/listen/bootstrap.js';

if (process.env.MUSIC_ROOT) {
  await import('./institution.js');
} else {
  if (!['development', 'test'].includes(process.env.NODE_ENV ?? 'development')) throw Error('Local only');
  const root = resolve(process.env.MAX_MUSIC_LISTENER_DIR || join(homedir(), '.max-music-listener'));
  const catalog = prepareListener(root);
  process.env.MAX_MUSIC_DATA_DIR = catalog;
  process.env.MAX_MUSIC_LISTENER_DIR = root;
  await import('../src/server.js');
}
