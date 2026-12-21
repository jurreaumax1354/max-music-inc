// Offline configuration review, never registered as a listener route.
import { readFileSync } from 'node:fs';
import { horizon, validateRoom, checkArtwork, moveCamera } from '../src/listen/room-config.js';
import { scene } from '../src/listen/room-scene.js';
import { editions, fixtureKey } from '../src/listen/fixtures.js';

const draft=structuredClone(horizon);
if (process.argv[2]) {
  const changes=JSON.parse(readFileSync(process.argv[2],'utf8'));
  for(const [key,value] of Object.entries(changes)) {
    if (!['theme','light','camera','layout','accessibility'].includes(key)) throw Error('Unsupported draft field');
    draft[key]=value;
  }
}
validateRoom(draft);
const [title,artist,,art]=editions[0];
if (draft.featured!==fixtureKey(0)||draft.artistRef!==fixtureKey(0)+':artist'||
    artist!=='Sora Vale'||title!=='Afterglow'||art!==9) throw Error('Catalog binding changed');
await checkArtwork(readFileSync(new URL('../src/listen/art/9.jpg',import.meta.url)),draft);
const shots=['Home','ArrowLeft','ArrowRight','ArrowUp'].map(key=>{
  const camera=moveCamera(draft.camera,key,draft.camera);
  return {camera,surfacePercent:scene(draft,camera,16/9).surface};
});
console.log(JSON.stringify({scope:'offline blocking only',draft,shots},null,2));
