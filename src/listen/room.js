import { webgl, software } from './sleeve.js';
import { checkArtwork, moveCamera } from './room-config.js';
import { materials, scene } from './room-scene.js';

export function mountRoom(root,{config,release}) {
  const find=s=>root.querySelector(s);
  const canvas=find('canvas'), panel=find('.room-panel'), mode=find('.room-mode');
  const surface=find('.room-surface'), message=find('.room-status');
  const toggle=find('.room-toggle'), controls=find('.room-controls');
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const events=new AbortController();
  const {signal}=events;
  let renderer, bitmap, resize, frame, last, start, flat=config.accessibility.startFlat;
  let camera={...config.camera}, target=camera;
  function stop() {
    cancelAnimationFrame(frame);
    frame=null;
    last=null;
  }
  function dispose() {
    events.abort();
    stop();
    resize?.disconnect();
    renderer?.dispose();
    renderer=null;
    bitmap?.close();
    canvas.width=0;
  }
  function showFlat(reason) {
    stop();
    flat=true;
    panel.hidden=true;
    controls.hidden=true;
    mode.textContent='2D view';
    message.textContent=reason;
    toggle.hidden=!renderer;
    toggle.textContent='Explore in 3D';
    find('.room-list').hidden=false;
  }
  function failed() {
    if(signal.aborted) return;
    const focus=panel.contains(document.activeElement)||controls.contains(document.activeElement);
    dispose();
    showFlat('3D unavailable. Use the release link below.');
    if (focus) find('.room-list a').focus();
  }
  function schedule() {
    if (!flat && renderer && frame==null && !document.hidden) frame=requestAnimationFrame(draw);
  }
  function draw(time) {
    frame=null;
    try {
      const blend=config.accessibility.reduceMotion||reduced.matches?1:1-Math.exp(-(time-(last??time-16))/68);
      last=time;
      camera={x:camera.x+(target.x-camera.x)*blend,z:camera.z+(target.z-camera.z)*blend};
      if (Math.abs(target.x-camera.x)+Math.abs(target.z-camera.z)<.008) {
        camera=target;
        last=null;
      } else schedule();
      const {clientWidth:w,clientHeight:h}=canvas;
      if (!w || !h) return;
      const width=Math.min(w,960),height=Math.round(width*h/w);
      if (canvas.width!==width || canvas.height!==height) {
        canvas.width=width;
        canvas.height=height;
      }
      const view=scene(config,camera,w/h);
      renderer.draw(view.vertices,width,height);
      for (const [name,value] of Object.entries(view.surface)) surface.style[name]=value+'%';
    } catch { failed(); }
  }
  function navigate(key) {
    target=moveCamera(target,key,config.camera);
    find('output').textContent=(target.x===0?'Center':target.x<0?'Left '+(-target.x):'Right '+target.x)+' · '+target.z+' m';
    schedule();
  }
  function showRoom() {
    flat=false;
    panel.hidden=false;
    controls.hidden=false;
    find('.room-list').hidden=true;
    message.textContent=config.description;
    toggle.hidden=false;
    toggle.textContent='2D view';
    mode.textContent=canvas.dataset.backend;
    navigate('Home');
  }
  toggle.addEventListener('click',()=>{
    if (flat) showRoom();
    else showFlat(config.description);
  },{signal});
  for (const button of controls.querySelectorAll('[data-step]')) {
    button.addEventListener('click',()=>navigate(button.dataset.step),{signal});
  }
  canvas.addEventListener('keydown',e=>{
    if (['ArrowRight','ArrowLeft','ArrowDown','ArrowUp','Home'].includes(e.key)) {
      e.preventDefault();
      navigate(e.key);
    }
  },{signal});
  canvas.addEventListener('pointerdown',e=>{
    if(e.isPrimary && e.button===0) {
      canvas.setPointerCapture(e.pointerId);
      start=e;
    }
  },{signal});
  canvas.addEventListener('pointermove',e=>{
    if(start?.pointerId!==e.pointerId) return;
    const x=e.clientX-start.clientX,y=e.clientY-start.clientY;
    if(Math.max(Math.abs(x),Math.abs(y))<35) return;
    navigate(Math.abs(x)>Math.abs(y)?x>0?'ArrowRight':'ArrowLeft':y>0?'ArrowDown':'ArrowUp');
    start=e;
  },{signal});
  canvas.addEventListener('lostpointercapture',()=>{start=null;},{signal});
  document.addEventListener('visibilitychange',()=>document.hidden?stop():schedule(),{signal});
  canvas.addEventListener('webglcontextlost',failed,{signal});
  canvas.addEventListener('contextlost',failed,{signal});

  async function load() {
    const response=await fetch('/listen/art/'+release.art,{signal});
    if(!response.ok) throw Error('Missing artwork');
    const blob=await response.blob();
    await checkArtwork(await blob.arrayBuffer(),config);
    const image=await createImageBitmap(blob);
    if(signal.aborted) return image.close();
    bitmap=image;
    const atlas=materials(config,image,release.artist);
    const options={alpha:false,depth:false,antialias:true};
    const gl=canvas.getContext('webgl2',options)||canvas.getContext('webgl',options);
    renderer=gl?webgl(gl,atlas):software(canvas,atlas,atlas.width);
    canvas.dataset.backend=gl?'WebGL':'Software 3D';
    resize=new ResizeObserver(schedule);
    resize.observe(canvas);
    if(flat) showFlat(config.description);
    else showRoom();
  }
  load().catch(failed);
  return dispose;
}
