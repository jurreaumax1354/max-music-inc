// One procedural texture atlas for both WP012-B backends. Coordinates in pixels.
const tiles={
  wall:[0,0,1024,384], art:[0,384,384,384], floor:[384,384,640,384],
  side:[0,768,512,256], speaker:[512,768,128,256], base:[640,768,384,256],
};

export function materials(config,art,artist) {
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=1024;
  const ctx=canvas.getContext('2d');
  const accent=config.theme==='dusk'?'#ffba87':'#caff74';
  function tile(name,paint) {
    const [x,y,w,h]=tiles[name];
    ctx.save();
    ctx.translate(x,y);
    ctx.beginPath();
    ctx.rect(0,0,w,h);
    ctx.clip();
    paint(w,h);
    ctx.restore();
  }
  function fill(color,...box) {
    ctx.fillStyle=color;
    ctx.fillRect(...box);
  }
  function fade(y,h,from,to) {
    const gradient=ctx.createLinearGradient(0,y,0,y+h);
    gradient.addColorStop(0,from);
    gradient.addColorStop(1,to);
    return gradient;
  }
  function neon(...box) {
    ctx.save();
    ctx.shadowBlur=14;
    ctx.shadowColor=accent;
    fill(accent,...box);
    ctx.restore();
  }
  tile('art',(w,h)=>ctx.drawImage(art,0,0,w,h));
  tile('wall',(w,h)=>{
    fill('#121619',0,0,w,h);
    ctx.drawImage(art,0,145,art.width,art.height*.67,0,0,w,h);
    fill('#06090b38',0,0,w,h);
    for (let x=0;x<w;x+=80) fill('#111417',x,0,6,h);
    fill('#101215',232,0,560,h);
    fill(fade(0,h,'#353839','#16181a'),240,0,544,h);
    for(let i=240;i<784;i+=6) fill('#090b0dc9',i,0,3,h);
    for(const x of [238,780]) neon(x,0,3,h);
    ctx.font='bold 31px Arial';
    ctx.textAlign='center';
    ctx.fillStyle='#f5f6ed';
    ctx.fillText(artist.toUpperCase().split('').join(' '),512,45,320);
    // Decorative equalizer fins. These never sample the listener's audio.
    for (const direction of [-1,1]) {
      for(let i=0;i<14;i++) {
        const height=16+Math.round(95*Math.abs(Math.sin(i*1.7)*Math.cos(i*.42)));
        fill(accent+'aa',510+direction*(155+i*7),187-height/2,3,height);
      }
    }
    neon(0,h-6,w,3);
  });
  tile('floor',(w,h)=>{
    fill(fade(0,h,'#565b51','#14161b'),0,0,w,h);
    ctx.save();
    ctx.translate(0,h);
    ctx.scale(1,-1);
    ctx.globalAlpha=.22;
    ctx.filter='blur(9px)';
    ctx.drawImage(canvas,0,0,1024,384,0,0,w,h);
    ctx.restore();
    for(let i=0;i<w;i+=64) fill('#121416aa',i,0,1,h);
    for(let j=0;j<h;j+=48) fill('#111418aa',0,j,w,1);
    const shadow=ctx.createRadialGradient(320,83,2,320,83,170);
    shadow.addColorStop(0,'#000e');
    shadow.addColorStop(1,'#0000');
    fill(shadow,0,0,w,h);
  });
  tile('side',(w,h)=>{
    fill(fade(0,h,'#353838','#15161a'),0,0,w,h);
    for(let i=0;i<w;i+=10) fill('#0d1012',i,0,5,h);
    for(let i=48;i<w;i+=92) neon(i,0,3,h);
    neon(0,h-4,w,3);
  });
  tile('speaker',(w,h)=>{
    fill('#090b0e',0,0,w,h);
    fill(fade(0,h,'#353737','#16191d'),4,4,w-8,h-8);
    for (const [y,r] of [[53,29],[161,54]]) {
      const cone=ctx.createRadialGradient(64,y,0,64,y,r);
      for(const [stop,color] of [[0,'#353638'],[.3,'#090a0d'],[.72,'#38393b'],[.92,'#0b0c10'],[1,'#202326']])
        cone.addColorStop(stop,color);
      ctx.fillStyle=cone;
      ctx.beginPath();
      ctx.arc(64,y,r,0,Math.PI*2);
      ctx.fill();
    }
    neon(59,233,10,3);
  });
  tile('base',(w,h)=>{
    fill(fade(0,h,'#55595a','#0e1014'),0,0,w,h);
    fill('#141619',0,28,w,h-55);
    neon(0,218,w,7);
  });
  return canvas;
}

// Camera slides in a bounded volume. Off-axis projection keeps the wall in view.
// Paint far to near: the room shell, speaker cabinets, plinth and framed cover.
export function scene(config,camera,aspect) {
  const data=[];
  const focal=Math.min(2.65,aspect*1.78);
  const eye=2.35;
  function project([x,y,z]) {
    const depth=camera.z-z;
    return [(x-camera.x+depth*camera.x/camera.z)*focal/aspect,(y-eye)*focal,depth];
  }
  function quad(tile,points,light=1) {
    const [x,y,w,h]=tiles[tile];
    for(const n of [0,1,2,0,2,3]) {
      const [a,b,d]=project(points[n]);
      // Scale homogeneous coordinates together to fit the sleeve shader near plane.
      data.push(a*6,b*6,d*6,(x+(n===1||n===2?w-2:1))/1023,(y+(n>1?h-2:1))/1023,light*config.light);
    }
  }
  const front=(tile,l,r,b,t,z,k)=>quad(tile,[[l,t,z],[r,t,z],[r,b,z],[l,b,z]],k);
  const level=(tile,l,r,y,z0,z1,k)=>quad(tile,[[l,y,z0],[r,y,z0],[r,y,z1],[l,y,z1]],k);
  const side=(tile,x,b,t,z0,z1,k)=>quad(tile,[[x,t,z0],[x,t,z1],[x,b,z1],[x,b,z0]],k);
  const end=camera.z-.5;
  front('wall',-6.8,6.8,0,5,0);
  for (const x of [-6.8,6.8]) side('side',x,0,5,0,end);
  level('side',-6.8,6.8,5,0,end,.72);
  level('floor',-6.8,6.8,0,0,end);
  function box(tile,x,width,b,t,z,depth) {
    const l=x-width/2,r=x+width/2;
    if (camera.x<l) side('base',l,b,t,z-depth,z,.55);
    if (camera.x>r) side('base',r,b,t,z-depth,z,.55);
    if (eye>t) level('base',l,r,t,z-depth,z,.8);
    front(tile,l,r,b,t,z);
  }
  for(const x of [-3.35,3.35]) box('speaker',x,.85,0,1.7,1.3,.86);
  box('base',0,3.5,0,.62,2.3,1.9);
  const {width,height}=config.layout;
  const low=height-width/2,high=height+width/2;
  box('base',0,width+.12,low-.06,high+.06,1.54,.16);
  front('art',-width/2,width/2,low,high,1.55,1.06);
  const [x,y,z]=project([0,height,1.55]);
  return {vertices:new Float32Array(data),surface:{
    left:(1+x/z)*50, top:(1-y/z)*50, width:50*width*focal/(aspect*z), height:50*width*focal/z,
  }};
}
