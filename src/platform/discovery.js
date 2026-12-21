import { check, integer } from '../enterprise/authority.js';
export function search(rows,query='',offset=0) {
  check(typeof query==='string' && query.length<=80,'QUERY_INVALID',422);
  integer(offset,0,1000);
  const matches=rows.filter(r=>r.tracks.some(t=>t.version) &&
    (r.title+' '+r.artist).toLowerCase().includes(query.toLowerCase()));
  return {releases:matches.slice(offset,offset+20),next:matches.length>offset+20?offset+20:null};
}
