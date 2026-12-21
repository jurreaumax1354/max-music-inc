import { integer } from '../enterprise/authority.js';
export function allocate(pool,bps,held) {
  integer(pool,0,1000000);integer(bps,0,10000);
  if(held)return {artist:0,label:0,held:pool};
  const artist=Math.floor(pool*bps/10000);
  return {artist,label:pool-artist,held:0};
}
