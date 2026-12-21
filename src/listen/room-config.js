// Curated fixture registry. Names are display labels, never lookup keys or grants.
const binding = {
  environment:'vale-horizon', artistRef:'wp011-listener-0:artist',
  releaseRef:'wp011-listener-0', artist:'Sora Vale', title:'Afterglow', art:9,
};
const cover = {
  id:'vale-horizon-cover', version:1, type:'cover', format:'image/jpeg',
  source:'WP011-A/art/9.jpg', creator:'wp011-fixture-art',
  attribution:'MAX MUSIC INC. · synthetic artwork', review:'synthetic-only',
  usage:'local-display-only', environment:binding.environment,
  sha256:'840ee9bf9dcfeeda219423dd37621d4f6d2d8ca2c6304d027857800b35667b7f',
};

export const horizon = {
  id:binding.environment, version:1, artistRef:binding.artistRef, featured:binding.releaseRef,
  title:'Horizon Room', description:'Explore Sora Vale’s listening room and open the featured EP.',
  theme:'obsidian', light:1, layout:{height:2.45, width:2.5},
  asset:{...cover}, camera:{x:0,z:10}, accessibility:{reduceMotion:false, startFlat:false},
};

const inRange=(x,a,b)=>Number.isFinite(x) && x>=a && x<=b;
function fields(value,template) {
  return value && typeof value==='object' && !Array.isArray(value) &&
    Object.keys(value).length===Object.keys(template).length &&
    Object.keys(template).every(k=>Object.hasOwn(value,k));
}

export function validateRoom(c) {
  if (!fields(c,horizon) || c.id!==binding.environment || c.version!==1 ||
      c.artistRef!==binding.artistRef || c.featured!==binding.releaseRef ||
      ![c.title,c.description].every(s=>typeof s==='string' && s.trim() && s.length<=120) ||
      c.title.length>32 || !['obsidian','dusk'].includes(c.theme) || !inRange(c.light,.5,1.2) ||
      !fields(c.layout,horizon.layout) || !inRange(c.layout.height,2.3,2.6) || !inRange(c.layout.width,2,2.6) ||
      !fields(c.camera,horizon.camera) || !inRange(c.camera.x,-3,3) || !inRange(c.camera.z,7,11) ||
      !fields(c.accessibility,horizon.accessibility) || Object.values(c.accessibility).some(v=>typeof v!=='boolean') ||
      !fields(c.asset,cover) || !Object.entries(cover).every(([k,v])=>c.asset[k]===v)) {
    throw Error('Unrecognized room configuration or asset');
  }
  return c;
}

// The existing listener projection maps one unique artwork index per fixture.
// Only accept the exact projected edition; bind the runtime to its current UUIDs.
export function resolveRoom(releases,c=horizon) {
  validateRoom(c);
  const matches=releases.filter(r=>r.art===binding.art);
  const r=matches[0];
  if (matches.length!==1 || !r.id || r.artist!==binding.artist || r.title!==binding.title ||
      !r.tracks.length || !r.tracks.every(t=>t.id && t.state==='available' && t.version)) return null;
  return {config:c,release:r,key:JSON.stringify([c.id,c.version,c.asset.sha256,r.id,
    r.tracks.map(t=>[t.id,t.version])])};
}

export async function checkArtwork(bytes,c=horizon) {
  validateRoom(c);
  const digest=await crypto.subtle.digest('SHA-256',bytes);
  if (Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,'0')).join('')!==c.asset.sha256)
    throw Error('Artwork integrity mismatch');
}

export function moveCamera(camera,key,home=horizon.camera) {
  const {x,z}=camera;
  switch(key) {
    case 'ArrowLeft': return {x:Math.max(-3,x-1),z};
    case 'ArrowRight': return {x:Math.min(3,x+1),z};
    case 'ArrowUp': return {x,z:Math.max(7,z-1)};
    case 'ArrowDown': return {x,z:Math.min(11,z+1)};
    case 'Home': return {...home};
    default: return camera;
  }
}
