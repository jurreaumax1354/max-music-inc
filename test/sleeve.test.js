import test from 'node:test';
import assert from 'node:assert/strict';
import { mesh, rasterize, webgl } from '../src/listen/sleeve.js';
import { setup } from '../support/listener.js';

test('perspective cover has a visible spine, unequal depths and stays inside the frustum',()=>{
  const angled=mesh(-0.56,0.34);
  assert.equal(angled.length,3*6*6);
  assert.notEqual(angled[2],angled[8]);
  assert.equal(mesh(Math.PI/2,0).length,36);
  for (let x=-1;x<=1;x+=.2) {
    for (let y=-3.2;y<3.2;y+=.1) {
      const shape=mesh(y,x);
      assert(shape.length>=36 && shape.length<=108);
      for (let i=0;i<shape.length;i+=6) {
        const [a,b,w,u,v]=shape.subarray(i,i+5);
        assert(Math.max(Math.abs(a),Math.abs(b),Math.abs(w-5))<w);
        assert(u>=0 && u<=1 && v>=0 && v<=1);
      }
    }
  }
});

test('software rasterizer preserves four artwork corners, transparent surround and visible edge thickness',()=>{
  const pixels=new Uint8ClampedArray(100*100*4);
  const tex=[230,0,0,255,0,230,0,255,0,0,230,255,230,230,0,255];
  const rgb=(x,y)=>Array.from(pixels.slice((y*100+x)*4,(y*100+x)*4+3),c=>c>100);
  rasterize(mesh(0,0),pixels,100,tex,2);
  assert.deepEqual(rgb(25,25),[true,false,false]);
  assert.deepEqual(rgb(75,25),[false,true,false]);
  assert.deepEqual(rgb(25,75),[false,false,true]);
  assert.deepEqual(rgb(75,75),[true,true,false]);
  assert.equal(pixels[3],0);
  rasterize(mesh(Math.PI/2,0),pixels,100,tex,2);
  assert.equal(pixels[(50*100+25)*4+3],0);
  assert.equal(pixels[(50*100+50)*4+3],255);
});

test('WebGL resource ownership survives shader, upload and draw failures (instrumented API double)',()=>{
  for (const failure of ['compile','upload','lost','none']) {
    const live=new Set();
    let draws=0;
    const gl=new Proxy({
      getShaderParameter:()=>failure!=='compile',
      getProgramParameter:()=>true,
      texImage2D(){if(failure==='upload') throw Error('texture');},
      drawArrays(mode,first,count){draws++;assert.equal(count,18);},
      isContextLost:()=>failure==='lost',
      getError:()=>0, NO_ERROR:0,
    },{
      get(target,key) {
        if(key in target) return target[key];
        if(key.startsWith('create')) return ()=>{const obj={};live.add(obj);return obj;};
        if(key.startsWith('delete')) return obj=>assert(live.delete(obj));
        return ()=>{};
      },
    });
    if (['compile','upload'].includes(failure)) assert.throws(()=>webgl(gl,{}));
    else {
      const renderer=webgl(gl,{});
      const draw=()=>renderer.draw(mesh(-0.56,0.34),320);
      if(failure==='lost') assert.throws(draw);
      else draw();
      assert.equal(draws,1);
      renderer.dispose();
    }
    assert.equal(live.size,0);
  }
});

test('listener serves opted-in module and selected JPEG without granting preview access',async t=>{
  const {client,request}=await setup(t);
  const visitor=client();
  const release=(await visitor.state()).releases[0];
  const script=await request('/listen/sleeve.js');
  assert.match(script.headers.get('content-type'),/javascript/);
  assert.equal((await request('/listen/art/'+release.art)).headers.get('content-type'),'image/jpeg');
  assert.equal((await visitor.audio(release.tracks[0].version)).status,401);
  assert.equal((await request('/listen/sleeve.js/other')).status,404);
});
