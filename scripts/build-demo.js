import { mkdir, copyFile, writeFile, mkdtemp, rm, rename } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { editions } from '../src/listen/fixtures.js';

// Only the explicit offline archive command may regenerate WP020.
if (process.argv[2] !== '--local-only' || process.env.npm_lifecycle_event !== 'build:demo' ||
    process.env.CI || process.env.WORKERS_CI) {
  throw Error('WP020 is local-only. Use npm run build for max-music-inc.');
}

const output = fileURLToPath(new URL('../.wp020-build/',import.meta.url));
const source = new URL('../src/demo/',import.meta.url);
await mkdir(output,{recursive:true});
const stage = await mkdtemp(join(output,'staging-'));
try {
  for (const file of ['index.html','demo.css','demo.js']) await copyFile(new URL(file,source),join(stage,file));
  await copyFile(new URL('../src/listen/sleeve.js',import.meta.url),join(stage,'sleeve.js'));
  const items = editions.slice(0,3).map(([title,artist,genre],i)=>({title,artist,genre,cover:'/assets/cover-'+i+'.svg'}));
  await writeFile(join(stage,'catalog.json'),JSON.stringify(items));
  for (const [i,[dark,light]] of [['#252855','#fa9652'],['#351f60','#d889fb'],['#0b3946','#65ecd0']].entries()){
    await writeFile(join(stage,'cover-'+i+'.svg'),`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
<defs><linearGradient id="bg" x2="1" y2="1"><stop stop-color="${dark}"/><stop offset="1" stop-color="#101123"/></linearGradient></defs>
<rect width="512" height="512" fill="url(#bg)"/><circle cx="256" cy="239" r="130" fill="${light}"/>
<path d="M0 410L512 164M0 464L512 218M0 518L512 272" stroke="#111325" stroke-width="21"/>
<text x="32" y="478" fill="#fff" font-family="sans-serif" font-size="28" letter-spacing="5">MAX / 0${i+1}</text></svg>`);
  }
  const dest=join(output,'public');
  await rm(dest,{recursive:true,force:true});
  await rename(stage,dest);
  console.log('Built 8 curated files in .wp020-build/public');
} finally {
  await rm(stage,{recursive:true,force:true});
}
