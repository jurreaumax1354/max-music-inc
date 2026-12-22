import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { setup } from '../support/listener.js';
import { register } from '../src/media/assets.js';
import { changeRelease } from '../src/catalog/rights.js';

test('listener catalog allowlist, profile, CSRF, logout and staff domain separation', async t => {
  const { client, request, key, catalog } = await setup(t);
  const user = client();
  catalog(data => {
    const [id, item] = data.releases[0];
    data.releases.push([id+'x', { ...item, id: id+'x', title: 'Private draft' }]);
  });
  const guest = await user.state();
  assert.equal(guest.listener, null);
  assert.equal(guest.releases.length, 9);
  assert.doesNotMatch(JSON.stringify(guest), /Private draft|evidence|reviewer|decision|sha256|staff|audit|originals|rightsHolder|provenance|synthetic-editor/);
  assert.deepEqual(guest.releases.slice(-2).map(r => r.tracks[0].state), ['restricted', 'incomplete']);
  const { version } = guest.releases[0].tracks[0];
  assert.equal((await user.audio(version)).status, 401);
  await user.action('create', { name: 'local-operator', password: key }, 401);
  const staff = await request('/admin/login', { method: 'POST', body: new URLSearchParams({ key }), redirect: 'manual' });
  const cookie = staff.headers.get('set-cookie').split(';')[0];
  assert.equal((await request('/listen/audio?id='+version, { headers: { cookie } })).status, 401);
  await user.action('create', { name: 'local-test', password: randomUUID(), role: 'Administrator' });
  const account = (await user.state()).listener;
  assert.deepEqual(Object.keys(account).sort(), ['lists','name','releases','tracks']);
  assert.equal((await request('/admin', { headers: { cookie: user.cookie() } })).status, 401);
  await user.action('new', { title: 'Mine' }, 403, 'wrong');
  await user.action('staff', {}, 400);
  await user.action('logout');
  assert.equal((await user.audio(version)).status, 401);
  assert.equal((await user.state()).listener, null);
});

test('listener libraries and ordered playlists persist across process restart and reject foreign mutations', async t => {
  const { client, restart } = await setup(t);
  const a = client(), b = client();
  const credentials = { name:'sol', password: randomUUID() };
  await a.action('create', credentials);
  await b.action('create', { name:'luna', password: randomUUID() });
  const { listener, releases } = await a.state();
  assert.deepEqual(listener.lists, []);
  const [one, two, three] = releases[0].tracks;
  await a.action('track', { track:one.id });
  await a.action('release', { id:releases[0].id });
  const { id } = (await a.action('new', { title:'Morning' })).lists[0];
  await a.action('rename', { id, title:'Afternoon' });
  await a.action('add', { id, track:one.id });
  await a.action('add', { id, track:two.id });
  await a.action('add', { id, track:two.id }, 400);
  await a.action('add',{id,track:three.id});
  await a.action('move', { id, track:two.id, direction:-1 });
  assert.deepEqual((await a.action('remove',{id,track:three.id})).lists[0].tracks,[two.id,one.id]);
  for (const action of ['delete','add','rename','move','remove']) {
    await b.action(action, { id, title:'Other', track:one.id, direction:-1, name:'sol' }, 400);
  }
  assert.deepEqual((await b.state()).listener, { name:'luna', releases:[], tracks:[], lists:[] });
  await restart();
  assert.equal((await a.state()).listener, null);
  await a.action('login', { ...credentials, password:randomUUID() }, 401);
  await a.action('login', credentials);
  assert.deepEqual((await a.state()).listener, {
    name:'sol', releases:[releases[0].id], tracks:[one.id],
    lists:[{ id, title:'Afternoon', tracks:[two.id,one.id] }],
  });
  assert.deepEqual((await a.action('remove', { id, track:two.id })).lists[0].tracks, [one.id]);
  assert.deepEqual((await a.action('delete', { id })).lists, []);
  assert.deepEqual((await a.action('track', { track:one.id })).tracks, []);
  assert.deepEqual((await a.action('release', { id:releases[0].id })).releases, []);
});

test('listener preview ranges, territory, live revocation, exact-version replacement and integrity denial', async t => {
  const { client, restart, catalog } = await setup(t);
  const a = client();
  const credentials = { name:'echo', password:randomUUID() };
  await a.action('create', credentials);
  const [r, other, bad, , legacy] = (await a.state()).releases;
  const version = r.tracks[0].version;
  const response = await a.audio(version, 'bytes=0-3');
  assert.equal(response.status, 206);
  assert.equal(await response.text(), 'RIFF');
  assert.match(response.headers.get('cache-control'), /no-store/);
  assert.equal((await a.audio(version,'bytes=-10','HEAD')).status, 206);
  assert.equal((await a.audio(version,'bytes=9999999-')).status, 416);
  const unapproved = catalog.read(data => data.assets.at(-1).id);
  assert.equal((await a.audio(unapproved)).status, 403);
  const today = new Date().toISOString().slice(0,10);
  const actor = 'other-reviewer';
  const replaced = catalog(data => {
    const audit = (type, fields) => data.audit.push({ at:new Date().toISOString(), type, actor, ...fields });
    const releases = new Map(data.releases);
    delete releases.get(legacy.id).decision.media;
    const release = releases.get(r.id);
    const form = new URLSearchParams({ revision:release.revision, decision:'REVOKED', rationale:'Synthetic drill' });
    assert.equal(changeRelease(release,'decide',form,actor,today), undefined);
    audit('decide', { releaseId:r.id, state:'REVOKED', evidence:release.evidence, decision:release.decision });
    const old = other.tracks[0];
    const bytes = Buffer.from(data.originals[old.version], 'base64');
    bytes[50] ^= 1;
    const fields = new Map(Object.entries({ recording:old.id, release:other.id, version:old.version,
      synthetic:'yes', revision:String(releases.get(other.id).revision), reason:'Test', audio:{ name:'fixture.wav',bytes } }));
    assert(register(data, fields, 'fixture-editor', today, audit, 'replace').location);
    data.originals[bad.tracks[0].version] = 'invalid';
    return data.assets.at(-1).id;
  });
  for (const id of [version, other.tracks[0].version, replaced, legacy.tracks[0].version]) {
    assert.equal((await a.audio(id,'bytes=0-9')).status, 403);
  }
  assert.equal((await a.audio(bad.tracks[0].version)).status, 409);
  const state = await a.state();
  assert.deepEqual(state.releases.slice(0,3).map(r=>r.tracks[0].state), ['restricted','restricted','unavailable']);
  assert(catalog.read(data => data.audit.some(e=>e.type==='playback_access'&&e.actor.startsWith('listener:'))));
  assert(catalog.read(data => data.audit.some(e=>e.type==='playback_denied'&&e.actor.startsWith('listener:'))));
  await restart('CA');
  await a.action('login', credentials);
  assert.equal((await a.audio(state.releases[3].tracks[0].version)).status, 403);
});
