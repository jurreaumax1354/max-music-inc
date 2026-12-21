import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createInterface } from 'node:readline';
import { test } from 'node:test';

function launch(overrides = {}) {
  const child = spawn(process.execPath, ['src/server.js'], {
    env: { ...process.env, NODE_ENV: 'test', PORT: '0', ...overrides },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const done = once(child, 'close');
  return { child, done };
}

test('local runtime serves probes, rejects other routes and drains on SIGTERM', { timeout: 10_000 }, async (t) => {
  const { child, done } = launch();
  const lines = createInterface({ input: child.stdout });
  t.after(async () => {
    lines.close();
    child.kill('SIGKILL');
    await done;
  });
  const [line] = await Promise.race([
    once(lines, 'line'),
    done.then(([code]) => { throw new Error(`Server exited before listening: ${code}`); }),
  ]);
  const { port } = JSON.parse(line);
  const base = `http://127.0.0.1:${port}`;
  const probe = await fetch(`${base}/healthz`);
  assert.equal(probe.status, 200);
  assert.equal(probe.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await probe.json(), { status: 'ok' });
  const ready = await fetch(`${base}/readyz`);
  assert.equal(ready.status, 200);
  assert.deepEqual(await ready.json(), { status: 'ready', scope: 'local' });
  const head = await fetch(`${base}/readyz`, { method: 'HEAD' });
  assert.equal(head.status, 200);
  assert.equal(await head.text(), '');
  const invalid = await fetch(`${base}/healthz`, { method: 'POST' });
  assert.equal(invalid.status, 405);
  assert.equal(invalid.headers.get('allow'), 'GET, HEAD');
  assert.equal((await fetch(`${base}/catalog`)).status, 404);
  child.kill('SIGTERM');
  assert.deepEqual(await done, [0, null]);
  await assert.rejects(fetch(`${base}/readyz`));
});

test('configuration refuses production and malformed ports', { timeout: 10_000 }, async () => {
  for (const overrides of [{ NODE_ENV: 'production' }, { PORT: '65536' }, { PORT: '3000x' }]) {
    const { child, done } = launch(overrides);
    let output = '';
    child.stdout.on('data', (part) => { output += part; });
    child.stderr.resume();
    assert.deepEqual(await done, [1, null]);
    assert.equal(output, '');
  }
});
