export class Refusal extends Error {
  constructor(code, status=403) { super(code); this.status=status; }
}
export function check(ok,code='DENIED',status=403) {
  if(!ok) throw new Refusal(code,status);
}
export function text(value,limit=120) {
  check(typeof value==='string' && value.trim() && value.length<=limit,'INVALID_TEXT',422);
  return value.trim();
}
export function integer(value,min,max) {
  check(Number.isSafeInteger(value) && value>=min && value<=max,'INVALID_NUMBER',422);
  return value;
}
export function get(rows,id) {
  const row=rows.find(r=>r.id===id);
  check(row,'NOT_FOUND',404);
  return row;
}
export function live(grant,at) {
  return grant && !grant.revoked && grant.start<=at && at<grant.end;
}
export function mandate(t,id,actor,at) {
  const row=get(t.mandates,id);
  check(live(row,at) && row.members.includes(actor.id),'MANDATE_REQUIRED');
  return row;
}
export function project(t,id,actor,at) {
  const row=get(t.projects,id);
  mandate(t,row.mandate,actor,at);
  return row;
}
export function distinct(actor,owner) {
  check(actor.id!==owner,'INDEPENDENT_REVIEW_REQUIRED');
}
export function operation(role,run) { return {role,run}; }
