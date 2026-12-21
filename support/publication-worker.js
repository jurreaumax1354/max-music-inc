// Crash-test driver. Only invoked against the disposable lab created by the tests.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { openPublication } from './publication.js';

const [root, action, stop] = process.argv.slice(2);
function interrupt(point) {
  if (stop === point) process.kill(process.pid, 'SIGKILL');
}
const journal = openPublication(join(root, 'journal'), 'restart-worker', {
  interrupt, faults: { duringTrust: () => interrupt('DURING_TRUST') },
});
const read = name => JSON.parse(readFileSync(join(root, name)));
if (action === 'publish') {
  interrupt('BEFORE_ANNOUNCEMENT');
  await journal.announce({ identity: read('identity'), bytes: readFileSync(join(root, 'bytes')) });
  await journal.resume();
} else if (action === 'retry') {
  await journal.resume();
} else if (action === 'stage') {
  await journal.recover(journal.inspect().receipt, join(root, 'partial'));
} else if (action === 'inspect') {
  console.log(JSON.stringify(journal.inspect()));
} else {
  throw new Error('Unknown drill');
}
