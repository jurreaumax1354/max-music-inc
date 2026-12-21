import { readFileSync, writeFileSync } from 'node:fs';
import { snapshot, stage, recover } from '../src/listen/recovery.js';

const [, , action, directory, file, input] = process.argv;
const copy = () => JSON.parse(readFileSync(file, 'utf8'));
if (action === 'snapshot') {
  const data = snapshot(directory, readFileSync(input));
  writeFileSync(file, JSON.stringify(data), { mode:0o600, flush:true, flag:'wx' });
  console.log(JSON.stringify({ sequence:data.sequence }));
} else if (action === 'stage') {
  process.stdout.write(JSON.stringify(stage(directory, copy())));
} else if (action === 'recover') {
  console.log(JSON.stringify(recover(directory, copy(), readFileSync(input))));
} else throw Error('Expected snapshot, stage or recover');
