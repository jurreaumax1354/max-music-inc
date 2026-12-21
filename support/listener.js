import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createInterface } from 'node:readline';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openStorage } from '../src/admin/storage.js';
export async function setup(t) {
  const root = mkdtempSync(join(tmpdir(), 'listener-'));
  const dir = join(root, 'demo');
  const key = randomUUID();
  let child, done, base;
  async function stop() {
    if (child && child.exitCode === null) child.kill('SIGTERM');
    if (done) await done;
  }
  t.after(async () => { await stop(); rmSync(root, { recursive: true, force: true }); });
  async function restart(territory = 'US') {
    await stop();
    child = spawn(process.execPath, ['scripts/listen.js'], { env: {
      NODE_ENV: 'test', PORT: '0', MAX_MUSIC_LISTENER_DIR: dir,
      MAX_MUSIC_TEST_TERRITORY: territory, MAX_MUSIC_ADMIN_KEY: key,
    } });
    done = once(child, 'close');
    const lines = createInterface({ input: child.stdout });
    const [line] = await Promise.race([once(lines, 'line'), done.then(() => { throw Error('Startup failed'); })]);
    lines.close();
    base = 'http://127.0.0.1:' + JSON.parse(line).port;
  }
  await restart();
  const request = (path, options) => fetch(base + path, options);
  function client() {
    let cookie = '', csrf = '';
    async function state() {
      const response = await request('/listen/state', { headers: { cookie } });
      assert.equal(response.status, 200);
      const data = await response.json();
      csrf = data.csrf || '';
      return data;
    }
    async function action(action, body = {}, expected = 200, token = csrf) {
      const response = await request('/listen/action', {
        method: 'POST', headers: { cookie, 'Content-Type': 'application/json', 'X-Listener-CSRF': token },
        body: JSON.stringify({ action, ...body }),
      });
      assert.equal(response.status, expected, action);
      if (action === 'create' || action === 'login') {
        if (response.ok) {
          assert.match(response.headers.get('set-cookie'), /HttpOnly; SameSite=Strict; Path=\/listen/);
          cookie = response.headers.get('set-cookie').split(';')[0];
          await state();
        }
      }
      return response.json();
    }
    function audio(id, range, method='GET') {
      return request('/listen/audio?id=' + encodeURIComponent(id), {
        method, headers: { cookie, ...(range ? { range } : {}) },
      });
    }
    return { state, action, audio, cookie: () => cookie };
  }
  return { dir, stop, restart, key, request, client, catalog: openStorage(join(dir, 'catalog')) };
}

