import { inspectWave } from './wave.js';
import { check } from '../enterprise/authority.js';

export function mixPcm(stems) {
  check(stems.length>=2&&stems.length<=4,'STEM_COUNT',422);
  const formats=stems.map(inspectWave), first=formats[0];
  check(formats.every(f=>f.sampleRate===first.sampleRate&&f.channels===first.channels&&
    f.durationMs===first.durationMs),'STEM_ALIGNMENT',422);
  const output=Buffer.from(stems[0]);
  // Deterministic equal-gain average with no clipping or timing conversion.
  for(let i=44;i<output.length;i+=2){
    const sample=stems.reduce((sum,stem)=>sum+stem.readInt16LE(i),0);
    output.writeInt16LE(Math.round(sample/stems.length),i);
  }
  return output;
}
