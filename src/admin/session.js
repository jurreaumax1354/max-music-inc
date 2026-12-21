import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

export function passwordRecord(password) {
  const salt = randomBytes(16).toString('hex');
  return { salt, hash: scryptSync(password, salt, 64).toString('hex') };
}

export function matchesPassword(record, password) {
  return timingSafeEqual(scryptSync(password, record.salt, 64), Buffer.from(record.hash, 'hex'));
}

export function equal(a, b) {
  const candidate = Buffer.from(a ?? '');
  const expected = Buffer.from(b);
  return candidate.length === expected.length && timingSafeEqual(candidate, expected);
}

// Each security domain owns its own store, cookie name and path.
export function sessionStore(name, path) {
  const token = () => randomBytes(32).toString('hex');
  const sessions = new Map();
  const cookie = value => name + '=' + value + '; HttpOnly; SameSite=Strict; Path=' + path;
  return {
    read(request) {
      const id = request.headers.cookie?.split(';').map(part => part.trim())
        .find(part => part.startsWith(name + '='))?.slice(name.length + 1);
      for (const [key, session] of sessions) if (session.expires <= Date.now()) sessions.delete(key);
      return { id, active: sessions.get(id) };
    },
    valid(id, active) {
      return active && active.expires > Date.now() && sessions.get(id) === active;
    },
    issue(old, user) {
      sessions.delete(old);
      const id = token();
      sessions.set(id, { user, csrf: token(), expires: Date.now() + 1800000 });
      return cookie(id);
    },
    end(id) {
      sessions.delete(id);
      return cookie('; Max-Age=0');
    },
  };
}
