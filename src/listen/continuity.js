import { enroll, hash, requireState } from '../recovery/ledger.js';
import { profile } from './library.js';

const uuid = x => typeof x === 'string' && /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/.test(x);
const check = ok => requireState(ok, 'INVALID_LISTENER_STATE');
function unique(ids, valid = uuid) {
  check(Array.isArray(ids) && ids.every(valid) && new Set(ids).size === ids.length);
}

export function validate(data) {
  check(Array.isArray(data.listeners) && data.listeners.length <= 32 && !data.staff.length &&
    !data.releases.length && !data.submissions.length && !data.keys.length && !data.recoveryHold);
  const ids = data.listeners.map(a => a.id);
  unique(ids);
  unique(data.listeners.map(a => a.name), n => typeof n === 'string' &&
    /^[a-z][a-z0-9-]{2,23}$/.test(n) && n !== 'local-operator');
  const created = data.audit.filter(e => e.type === 'listener_create').map(e => e.actor);
  check(hash(ids) === hash(created));
  unique(data.listeners.flatMap(a => a.lists.map(p => p.id)));
  const { tracks, releases } = data.references;
  unique(tracks);
  unique(releases);
  const recordings = xs => unique(xs, x => tracks.includes(x));
  for (const a of data.listeners) {
    check(Object.keys(a).every(k => ['id','name','salt','hash','tracks','releases','lists','status','preferences','resume','changes'].includes(k)));
    check(/^[a-f0-9]{32}$/.test(a.salt) && /^[a-f0-9]{128}$/.test(a.hash));
    const closed = data.audit.findLast(e => e.actor === a.id &&
      ['listener_deactivated','listener_deletion_requested'].includes(e.type));
    check((a.changes ?? 0) === data.audit.slice(data.ledger?.legacy ?? data.audit.length)
      .filter(e => e.actor === a.id && e.type.startsWith('library_')).length);
    check(a.status === closed?.type.slice('listener_'.length));
    recordings(a.tracks);
    unique(a.releases, id => releases.includes(id));
    check(Array.isArray(a.lists) && a.lists.length <= 50);
    for (const p of a.lists) {
      check(typeof p.title === 'string' && p.title.trim() && p.title.length <= 60 &&
        !/[\x00-\x1f]/.test(p.title) && Object.keys(p).length === 3);
      recordings(p.tracks);
    }
    if (a.preferences !== undefined) {
      const { volume, muted, repeat, shuffle } = a.preferences;
      check(Object.keys(a.preferences).length === 4 && Number.isFinite(volume) && volume >= 0 &&
        volume <= 1 && [muted, repeat, shuffle].every(x => typeof x === 'boolean'));
    }
    if (a.resume !== undefined) {
      const { queue, current, version, position } = a.resume;
      recordings(queue);
      check(Object.keys(a.resume).length === 4 && queue.includes(current) && uuid(version) &&
        Number.isFinite(position) && position >= 0);
    }
  }
}

export function initialize(store, releases) {
  if (!store.read(data => data.ledger)) store(data => {
    data.references = { releases: releases.map(r => r.id), tracks: releases.flatMap(r => r.tracks.map(t => t.id)) };
    validate(data);
    enroll(data);
    data.audit.push({ type:'listener_enrolled', actor:'local-listener', at:new Date().toISOString() });
  });
  store.read(validate);
  function write(operation) {
    return store(data => {
      validate(data);
      const result = operation(data);
      validate(data);
      return result;
    });
  }
  write.read = project => store.read(data => { validate(data); return project(data); });
  return write;
}

export function continuity(a, releases) {
  const available = releases.flatMap(r => r.tracks).filter(t => t.version);
  const saved = a.resume;
  const track = available.find(t => t.id === saved?.current && t.version === saved.version);
  const resume = track && saved.position * 1000 < track.duration ?
    { ...saved, queue:saved.queue.filter(id => available.some(t => t.id === id)) } : null;
  return { preferences:a.preferences, resume };
}

export function setContext(a, { preferences, resume }, releases) {
  if (!preferences) return false;
  const { volume, muted, repeat, shuffle } = preferences;
  if (!Number.isFinite(volume) || volume < 0 || volume > 1 ||
      ![muted, repeat, shuffle].every(x => typeof x === 'boolean')) return false;
  if (resume) {
    const { queue, current, version, position } = resume;
    if (!Array.isArray(queue) || new Set(queue).size !== queue.length || !queue.includes(current) ||
        !Number.isFinite(position) || position < 0) return false;
    const clean = { queue, current, version, position };
    if (continuity({ resume:clean }, releases).resume?.queue.length !== queue.length) return false;
    a.resume = clean;
  }
  a.preferences = { volume, muted, repeat, shuffle };
  return true;
}

export const exportAccount = a => ({ id:a.id, ...profile(a), preferences:a.preferences, resume:a.resume, status:a.status });
export const revision = a => hash([a.changes ?? 0, exportAccount(a)]);
