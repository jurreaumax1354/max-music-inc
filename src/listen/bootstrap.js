import { join } from 'node:path';
import { mkdirSync } from 'node:fs';
import { openStorage } from '../admin/storage.js';
import { seed } from './fixtures.js';

export function prepareListener(root) {
  const catalog = join(root, 'catalog');
  const library = join(root, 'library');
  if (mkdirSync(root, { mode: 0o700, recursive: true })) {
    openStorage(catalog)(seed);
    openStorage(library)(data => { data.listeners = []; });
  }
  return catalog;
}
