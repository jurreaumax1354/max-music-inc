import { randomUUID } from 'node:crypto';
import { matchesPassword, passwordRecord } from '../admin/session.js';

export function identify(data, action, { name, password }) {
  if (typeof name !== 'string' || !/^[a-z][a-z0-9-]{2,23}$/.test(name) ||
      name === 'local-operator' || typeof password !== 'string' || password.length < 16 || password.length > 128) return;
  const account = data.listeners.find(a => a.name === name);
  if (action === 'login') return account && matchesPassword(account, password) ? account : undefined;
  if (action !== 'create' || account || data.listeners.length >= 32) return;
  const listener = { id: randomUUID(), name, ...passwordRecord(password), tracks: [], releases: [], lists: [] };
  data.listeners.push(listener);
  return listener;
}

export function profile({ name, tracks, releases, lists }) {
  return { name, tracks, releases, lists };
}

export function modify(listener, { action, id, title, track, direction }, catalog) {
  const validTrack = catalog.some(r => r.tracks.some(t => t.id === track));
  const lists = listener.lists;
  const list = lists.find(l => l.id === id);
  if (action === 'track' || action === 'release') {
    const group = action === 'track' ? listener.tracks : listener.releases;
    const key = action === 'track' ? track : id;
    if (group.includes(key)) group.splice(group.indexOf(key), 1);
    else if (action === 'track' ? validTrack : catalog.some(r => r.id === id)) group.push(key);
    else return false;
    return true;
  }
  if (action === 'new' || action === 'rename') {
    if (typeof title !== 'string' || !title.trim() || title.length > 60 || /[\x00-\x1f]/.test(title)) return false;
    if (action === 'new' && lists.length < 50) lists.push({ id: randomUUID(), title: title.trim(), tracks: [] });
    else if (action === 'rename' && list) list.title = title.trim();
    else return false;
    return true;
  }
  if (!list) return false;
  const i = list.tracks.indexOf(track);
  if (action === 'delete') lists.splice(lists.indexOf(list), 1);
  else if (action === 'add' && validTrack && i === -1) list.tracks.push(track);
  else if (action === 'remove' && i >= 0) list.tracks.splice(i, 1);
  else if (action === 'move' && i >= 0 && [-1, 1].includes(direction) && list.tracks[i + direction]) {
    list.tracks.splice(i, 1);
    list.tracks.splice(i + direction, 0, track);
  } else return false;
  return true;
}
