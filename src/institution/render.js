import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { inspectWave } from '../media/wave.js';
import { check, integer } from '../enterprise/authority.js';

// Two-second, mono synthetic proxy profile. All edit points are sample offsets.
export const frames = 16000;
export function wave(samples) {
  const out=Buffer.alloc(44+frames*2);
  out.write('RIFF'); out.writeUInt32LE(out.length-8,4); out.write('WAVEfmt ',8);
  out.writeUInt32LE(16,16); out.writeUInt16LE(1,20); out.writeUInt16LE(1,22);
  out.writeUInt32LE(8000,24); out.writeUInt32LE(16000,28);
  out.writeUInt16LE(2,32); out.writeUInt16LE(16,34);
  out.write('data',36); out.writeUInt32LE(frames*2,40);
  for(let i=0;i<frames;i++) out.writeInt16LE(Math.round(samples(i)),44+i*2);
  return out;
}

// Standard MIDI file, format 0, 48 ticks/quarter. At 120 BPM four beats span the proxy.
export function score(notes) {
  const track=[0,0xff,0x51,3,7,0xa1,0x20];
  for(const note of notes)track.push(0,0x90,note,96,192/notes.length,0x80,note,0);
  track.push(0,0xff,0x2f,0);
  const header=Buffer.alloc(22);
  header.write('MThd');header.writeUInt32BE(6,4);
  header.writeUInt16BE(1,10);header.writeUInt16BE(48,12);
  header.write('MTrk',14);header.writeUInt32BE(track.length,18);
  return Buffer.concat([header,Buffer.from(track)]);
}

export function synth(notes, harmonic) {
  const step=frames/notes.length;
  return wave(i=>{
    const n=notes[Math.floor(i/step)];
    const phase=2*Math.PI*(i%step)*440*2**((n-69)/12)/8000;
    const envelope=Math.min(1,(i%step)/80,(step-i%step)/160);
    return 8500*envelope*(Math.sin(phase)+harmonic/100*Math.sin(2*phase));
  });
}

export function edit(raw,offset,fade) {
  const m=inspectWave(raw);
  check(m.channels===1 && m.sampleRate===8000 && raw.length>=44+2*(offset+frames),'TAKE_PROFILE');
  return wave(i=>raw.readInt16LE(44+2*(i+offset))*Math.min(1,i/fade,(frames-1-i)/fade));
}

export function normalize(mix,target) {
  const peak=inspectWave(mix).peak;
  check(peak>0,'SILENT_MIX');
  return wave(i=>mix.readInt16LE(44+i*2)*target/peak);
}

// Project a rotating eight-vertex rig through the reviewed shot cameras.
export function projectFrame(stage,frame) {
  integer(frame,0,15);
  const cut=stage.cuts.find(c=>c.from<=frame/8 && frame/8<c.to);
  const camera=stage.cameras.find(c=>c.name===cut.camera);
  const angle=frame*Math.PI/8;
  const vertices=Array.from({length:8},(_,i)=>{
    const x=i&1?1:-1, y=i&2?1:-1, z=i&4?1:-1;
    const depth=camera.z+x*Math.sin(angle)+z*Math.cos(angle);
    return [Math.round(64+125*(x*Math.cos(angle)-z*Math.sin(angle)-camera.x/2)/depth),
      Math.round(36+125*y/depth)];
  });
  return {vertices,caption:cut.caption,camera:camera.name};
}

export function picture(sequence,master,grade) {
  const pixels=Buffer.alloc(128*72*3*16,16);
  sequence.forEach(({vertices},frame)=>{
    const level=Math.abs(master.readInt16LE(44+frame*2000))/32768;
    for(const [i,[x,y]] of vertices.entries()) for(const bit of [1,2,4]) {
      const [u,v]=vertices[i^bit];
      for(let k=0;k<=64;k++){
        const a=Math.round(x+(u-x)*k/64), b=Math.round(y+(v-y)*k/64);
        if(a<0||a>=128||b<0||b>=72) continue;
        const pos=((frame*72+b)*128+a)*3;
        pixels[pos]=grade; pixels[pos+1]=155+Math.round(100*level); pixels[pos+2]=240;
      }
    }
  });
  const dir=mkdtempSync(join(tmpdir(),'music-proxy-'));
  try {
    writeFileSync(join(dir,'track.wav'),master,{mode:0o600});
    const result=spawnSync('ffmpeg',['-nostdin','-loglevel','error','-f','rawvideo',
      '-pixel_format','rgb24','-video_size','128x72','-framerate','8','-i','pipe:0',
      '-i','track.wav','-c:v','libvpx-vp9','-threads','1','-c:a','libvorbis','proxy.webm'],
      {cwd:dir,input:pixels,timeout:8000,maxBuffer:65536});
    check(result.status===0,'LOCAL_ENCODER_UNAVAILABLE',503);
    return readFileSync(join(dir,'proxy.webm'));
  } finally {
    rmSync(dir,{recursive:true,force:true});
  }
}
