import { passwordRecord, matchesPassword } from './session.js';
import { timingSafeEqual } from 'node:crypto';

export const roles = ['Administrator', 'Catalog Editor', 'Rights Reviewer', 'Auditor'];
const permissions = {
  Administrator: ['staff'],
  'Catalog Editor': ['ingest', 'edit', 'review', 'upload', 'replace', 'restore', 'rollback', 'play'],
  'Rights Reviewer': ['decide', 'play'],
  Auditor: [],
};

export function permits(user, action) {
  return permissions[user.role].includes(action) || (user.bootstrap && action === 'ingest');
}

export function changeStaff(data, form, actor) {
  const name = form.get('name');
  const role = form.get('role');
  if (!name || !/^[a-z][a-z0-9-]{2,31}$/.test(name) || name === actor || name === 'local-operator') {
    return 'Use another synthetic staff ID.';
  }
  const existing = data.staff.find(u => u.name === name);
  if (!roles.includes(role) && !(existing && role === 'disabled')) return 'Invalid role.';
  if (existing) {
    if (form.get('password')) return 'Leave password empty for role changes.';
    existing.role = role;
    existing.version++;
  } else {
    const password = form.get('password');
    if (!password || password.length < 16 || password.length > 128) return 'Use 16–128 characters.';
    data.staff.push({ name, role, ...passwordRecord(password), version: 1 });
  }
}

export function authenticate(data, form, accessKey) {
  const name = form.get('name') ?? 'local-operator';
  const password = form.get('key') ?? '';
  if (name === 'local-operator') {
    const key = Buffer.from(accessKey);
    const candidate = Buffer.from(password);
    if (candidate.length === key.length && timingSafeEqual(candidate, key)) {
      return { name, bootstrap: true, role: 'Administrator', version: 0 };
    }
  } else {
    const user = data.staff.find(u => u.name === name);
    if (user && user.role !== 'disabled' &&
        matchesPassword(user, password)) {
      return { name, role: user.role, version: user.version };
    }
  }
}
