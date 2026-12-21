import { createCheckpoint, verifyCheckpoint } from '../src/recovery/checkpoint.js';
import { reconcile, verifyStage } from '../src/recovery/reconcile.js';

const [action, ...args] = process.argv.slice(2);
try {
  if (action === 'checkpoint' && args.length === 4) {
    console.log(JSON.stringify(createCheckpoint(...args)));
  } else if (action === 'verify' && args.length === 2) {
    const { id, sequence } = verifyCheckpoint(...args).manifest;
    console.log(JSON.stringify({ id, sequence, integrity: 'verified' }));
  } else if (action === 'verify-stage' && args.length === 6) {
    console.log(JSON.stringify(verifyStage(...args)));
  } else if (action === 'reconcile' && args.length === 6) {
    const { runId, status, conflict } = reconcile(...args);
    console.log(JSON.stringify({ runId, status, conflict }));
    if (status === 'BLOCKED') process.exitCode = 1;
  } else {
    console.error('Expected checkpoint DIR PIN BUNDLE ACTOR | verify BUNDLE PIN | reconcile BUNDLE PIN WITNESS HEAD_PIN NEW_DIR ACTOR | verify-stage BUNDLE PIN WITNESS HEAD_PIN RESULT_DIR REPORT_PIN');
    process.exitCode = 2;
  }
} catch (error) {
  console.error(error.code ?? (/^[A-Z_]+$/.test(error.message) ? error.message : 'Recovery failed'));
  process.exitCode = 1;
}
