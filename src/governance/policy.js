import { check } from '../enterprise/authority.js';
export function actorFor(data,id) {
  const actor=data.enterprise.actors.find(a=>a.id===id && a.active);
  check(actor,'SESSION_REVOKED',401);
  const t=data.enterprise.tenants.find(t=>t.id===actor.tenant && t.members.includes(id));
  check(t);
  return {actor,t};
}
