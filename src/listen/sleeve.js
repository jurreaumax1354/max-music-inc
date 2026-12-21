// Six outward-facing quads, each a triangle pair. z+ faces the listener.
const corners = [[-1,1],[1,1],[1,-1],[-1,-1]];
const points = [-0.09,0.09].flatMap(z=>corners.map(([x,y])=>[x,y,z]));
const faces = [[4,5,6,7],[1,0,3,2],[0,4,7,3],[5,1,2,6],[0,1,5,4],[7,6,2,3]];

export function mesh(yaw, pitch) {
  const cy=Math.cos(yaw), sy=Math.sin(yaw), cx=Math.cos(pitch), sx=Math.sin(pitch);
  function rotate([x,y,z]) {
    const depth=z*cy-x*sy;
    return [x*cy+z*sy,y*cx-depth*sx,y*sx+depth*cx];
  }
  const vertices=points.map(rotate);
  const output=[];
  for (const [index,face] of faces.entries()) {
    const normal=rotate([[0,0,1],[0,0,-1],[-1,0,0],[1,0,0],[0,1,0],[0,-1,0]][index]);
    const [x,y,z]=normal;
    const light=0.74+0.32*Math.max(0,-0.45*x+0.45*y+0.77*z);
    // For a convex box the visible faces never overlap. Cull in camera space.
    const p=vertices[face[0]];
    if (x*p[0]+y*p[1]+z*(p[2]-5)>=0) continue;
    for (const i of [0,1,2,0,2,3]) {
      const [u,v]=corners[i];
      const [a,b,c]=vertices[face[i]];
      output.push(a*3.12,b*3.12,5-c,index<2?(u+1)/2:0.01+(u+1)*0.025,(1-v)/2,
        index<2?light:light*0.55);
    }
  }
  return new Float32Array(output);
}

export const vertexSource=`
attribute vec3 point;
attribute vec3 material;
varying mediump vec3 surface;
void main(){
  gl_Position=vec4(point.xy,point.z-5.0,point.z);
  surface=material;
}`;
export const fragmentSource=`
precision mediump float;
uniform sampler2D cover;
varying mediump vec3 surface;
void main(){
  gl_FragColor=vec4(texture2D(cover,surface.xy).rgb*surface.z,1.0);
}`;

export function webgl(gl,image) {
  const resources=[];
  function allocate(kind,...args) {
    const handle=gl['create'+kind](...args);
    if (!handle) throw Error('Allocation failed');
    resources.push(()=>gl['delete'+kind](handle));
    return handle;
  }
  function dispose() {
    gl.useProgram(null);
    while (resources.length) resources.pop()();
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
  try {
    const program=allocate('Program');
    for (const [type,source] of [[gl.VERTEX_SHADER,vertexSource],[gl.FRAGMENT_SHADER,fragmentSource]]) {
      const shader=allocate('Shader',type);
      gl.shaderSource(shader,source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader,gl.COMPILE_STATUS)) throw Error('Shader failure');
      gl.attachShader(program,shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program,gl.LINK_STATUS)) throw Error('Link failure');
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER,allocate('Buffer'));
    for (const [name,offset] of [['point',0],['material',12]]) {
      const location=gl.getAttribLocation(program,name);
      gl.enableVertexAttribArray(location);
      gl.vertexAttribPointer(location,3,gl.FLOAT,false,24,offset);
    }
    gl.bindTexture(gl.TEXTURE_2D,allocate('Texture'));
    for (const param of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D,param,gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,image);
    return {
      dispose,
      draw(vertices,size,height=size) {
        gl.viewport(0,0,size,height);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.bufferData(gl.ARRAY_BUFFER,vertices,gl.DYNAMIC_DRAW);
        gl.drawArrays(gl.TRIANGLES,0,vertices.length/6);
        if (gl.isContextLost() || gl.getError()!==gl.NO_ERROR) throw Error('Draw failure');
      },
    };
  } catch (error) {
    dispose();
    throw error;
  }
}

// Optional software fallback. Rasterize the same triangles with perspective-correct UVs.
export function rasterize(vertices,pixels,size,texture,width,height=size) {
  pixels.fill(0);
  function project(i) {
    const w=1/vertices[i+2];
    return [(1+vertices[i]*w)*size/2,(1-vertices[i+1]*w)*height/2,w,vertices[i+3]*w,vertices[i+4]*w];
  }
  for (let i=0;i<vertices.length;i+=18) {
    const [ax,ay,aw,au,av]=project(i), [bx,by,bw,bu,bv]=project(i+6), [cx,cy,cw,cu,cv]=project(i+12);
    const area=(by-cy)*(ax-cx)+(cx-bx)*(ay-cy);
    if (Math.abs(area)<0.001) continue;
    const x0=Math.max(0,Math.floor(Math.min(ax,bx,cx))), x1=Math.min(size,Math.ceil(Math.max(ax,bx,cx)));
    const y0=Math.max(0,Math.floor(Math.min(ay,by,cy))), y1=Math.min(height,Math.ceil(Math.max(ay,by,cy)));
    const light=vertices[i+5];
    for (let y=y0;y<y1;y++) {
      for (let x=x0;x<x1;x++) {
        const a=((by-cy)*(x+.5-cx)+(cx-bx)*(y+.5-cy))/area;
        const b=((cy-ay)*(x+.5-cx)+(ax-cx)*(y+.5-cy))/area;
        const c=1-a-b;
        if (a < -1e-7 || b < -1e-7 || c < -1e-7) continue;
        const scale=(width-1)/(a*aw+b*bw+c*cw);
        const u=Math.round((a*au+b*bu+c*cu)*scale);
        const v=Math.round((a*av+b*bv+c*cv)*scale);
        const dst=4*(y*size+x), src=4*(v*width+u);
        pixels[dst]=texture[src]*light;
        pixels[dst+1]=texture[src+1]*light;
        pixels[dst+2]=texture[src+2]*light;
        pixels[dst+3]=255;
      }
    }
  }
}

export function software(canvas,image,resolution=512) {
  const source=document.createElement('canvas');
  source.width=source.height=resolution;
  const ctx=source.getContext('2d');
  ctx.drawImage(image,0,0,resolution,resolution);
  const texture=ctx.getImageData(0,0,resolution,resolution).data;
  const target=canvas.getContext('2d');
  let frame;
  return {
    draw(vertices,size,height=size) {
      if (frame?.width!==size || frame.height!==height) frame=target.createImageData(size,height);
      rasterize(vertices,frame.data,size,texture,resolution,height);
      target.putImageData(frame,0,0);
    },
    dispose() { source.width=0; frame=null; },
  };
}

export function mount(root, useSoftware, fallback) {
  const canvas=root.querySelector('canvas'), image=root.querySelector('img');
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const events=new AbortController();
  const {signal}=events;
  let renderer, frame, drag, visible=true, last=0, slow=0, scale=1;
  let yaw=-0.56, pitch=0.17, targetYaw=yaw, targetPitch=pitch;

  function dispose() {
    events.abort();
    cancelAnimationFrame(frame);
    resize.disconnect();
    visibility.disconnect();
    renderer?.dispose();
    renderer=null;
    canvas.width=0;
  }
  function fail() {
    if (signal.aborted) return;
    dispose();
    fallback(useSoftware?'Rendering stopped. Showing 2D.':'WebGL unavailable. Showing 2D.',!useSoftware);
  }
  function request() {
    if (frame==null && renderer && visible && !document.hidden) frame=requestAnimationFrame(draw);
  }
  function draw(time) {
    frame=null;
    if (!renderer || !visible || document.hidden) return;
    try {
      const elapsed=last?time-last:16;
      const started=performance.now();
      last=time;
      const blend=reduced.matches || drag ? 1 : 1-Math.exp(-elapsed/52);
      yaw+=(targetYaw-yaw)*blend;
      pitch+=(targetPitch-pitch)*blend;
      const moving=Math.abs(targetYaw-yaw)+Math.abs(targetPitch-pitch)>0.002;
      if (!moving) {
        yaw=targetYaw;
        pitch=targetPitch;
        if (!drag) last=0;
      }
      const size=Math.max(1,Math.round(scale*Math.min(useSoftware?480:960,canvas.clientWidth*Math.min(devicePixelRatio,1.5))));
      if (canvas.width!==size) canvas.width=canvas.height=size;
      renderer.draw(mesh(yaw,pitch),size);
      // Input spacing is not GPU time. Only count expensive consecutive draws.
      slow=performance.now()-started>24 ? slow+1 : 0;
      if (slow>=6) scale=0.65;
      if (moving) request();
    } catch { fail(); }
  }
  function pause() {
    if (!visible || document.hidden) {
      cancelAnimationFrame(frame);
      frame=null;
      last=0;
    } else request();
  }
  const visibility=new IntersectionObserver(([entry])=>{visible=entry.isIntersecting; pause();});
  const resize=new ResizeObserver(request);
  function turn(dx,dy) {
    targetYaw+=dx;
    targetPitch=Math.max(-1,Math.min(1,targetPitch+dy));
    request();
  }
  const commands={
    ArrowLeft:()=>turn(-.4,0), ArrowRight:()=>turn(.4,0),
    ArrowUp:()=>turn(0,-.25), ArrowDown:()=>turn(0,.25),
    Home:()=>{targetYaw=targetPitch=0; request();},
  };
  canvas.addEventListener('keydown',e=>{
    if (Object.hasOwn(commands,e.key)) {
      e.preventDefault();
      commands[e.key]();
    }
  },{signal});
  for (const button of root.querySelectorAll('[data-turn]')) {
    button.addEventListener('click',commands[button.dataset.turn],{signal});
  }
  canvas.addEventListener('pointerdown',e=>{
    if (drag || e.button!==0) return;
    canvas.setPointerCapture(e.pointerId);
    drag=e;
    last=0;
  },{signal});
  canvas.addEventListener('pointermove',e=>{
    if (drag?.pointerId!==e.pointerId) return;
    turn((e.clientX-drag.clientX)*5/canvas.clientWidth,(e.clientY-drag.clientY)*3/canvas.clientHeight);
    drag=e;
  },{signal});
  canvas.addEventListener('lostpointercapture',()=>{drag=null;last=0;},{signal});
  document.addEventListener('visibilitychange',pause,{signal});
  canvas.addEventListener('webglcontextlost',fail,{signal});
  canvas.addEventListener('contextlost',fail,{signal});
  try {
    const options={alpha:true,depth:false,antialias:true};
    const gl=useSoftware?null:canvas.getContext('webgl2',options) || canvas.getContext('webgl',options);
    if (!useSoftware && !gl) throw Error('No WebGL');
    renderer=useSoftware?software(canvas,image):webgl(gl,image);
    visibility.observe(canvas);
    resize.observe(canvas);
    request();
  } catch { fail(); }
  return dispose;
}
