import { materials, scene } from '/listen/room-scene.js';
import { software } from '/listen/sleeve.js';
import { checkArtwork } from '/listen/room-config.js';

const $=s=>document.querySelector(s);
let state, dispose, stageId, stageGeneration=0;
const set=(id,value)=>{$(id).textContent=value;};
async function send(path,input) {
  const result=await fetch('/enterprise/'+path,input===undefined?{}:{
    method:'POST',headers:{'Content-Type':'application/json','X-Enterprise-CSRF':state?.csrf??''},
    body:JSON.stringify(input),
  });
  const data=await result.json();
  if(!result.ok)throw Error(data.error);
  return data;
}
async function refresh() {
  state=await send('state');
  $('#desk').hidden=false;$('#login').hidden=true;
  set('#identity',state.actor+' · '+state.tenant);
  const cards=[];
  for(const [name,value] of Object.entries(state.records)) {
    const card=document.createElement('div');card.className='card';
    const count=document.createElement('strong');count.textContent=Array.isArray(value)?value.length:value;
    card.append(count,name.replace(/([A-Z])/g,' $1'));
    cards.push(card);
  }
  $('#counts').replaceChildren(...cards);
  set('#records',JSON.stringify({records:state.records,audit:state.audit},null,2));
  const list=$('#command select'), current=list.value;
  list.replaceChildren(...state.allowed.map(op=>new Option(op,op)));
  if(state.allowed.includes(current))list.value=current;
}
function clearStage() {
  stageGeneration++;dispose?.();dispose=undefined;stageId=undefined;
  $('#stage').hidden=true;$('#scene').hidden=true;
}
async function stage(result) {
  clearStage();
  stageId=result.id;
  const token=stageGeneration, canvas=$('#scene');
  $('#stage').hidden=false;
  $('#cuts').replaceChildren(...result.cuts.map(c=>{
    const li=document.createElement('li');
    li.textContent=c.from+'–'+c.to+' s · '+c.camera+' · '+c.caption;return li;
  }));
  try {
    const response=await fetch('/listen/art/9');
    if(!response.ok)throw Error('Artwork unavailable');
    const blob=await response.blob();
    await checkArtwork(await blob.arrayBuffer(),result.config);
    const image=await createImageBitmap(blob);
    if(token!==stageGeneration){image.close();return;}
    const atlas=materials(result.config,image,'Sora Vale');
    image.close();
    const render=software(canvas,atlas,atlas.width);
    dispose=()=>render.dispose();
    canvas.hidden=false;
    function draw(camera) {
      if(token!==stageGeneration)return;
      canvas.width=Math.min(900,canvas.clientWidth);
      canvas.height=Math.round(canvas.width*7/16);
      if(canvas.width)render.draw(scene(result.config,camera,16/7).vertices,canvas.width,canvas.height);
      set('#mode','Software 3D · '+camera.name);
    }
    $('#cameras').replaceChildren(...result.cameras.map(camera=>{
      const button=document.createElement('button');button.textContent=camera.name;
      button.onclick=()=>{canvas.hidden=false;draw(camera);};return button;
    }));
    $('#flat').onclick=()=>{canvas.hidden=!canvas.hidden;if(!canvas.hidden)draw(result.cameras[0]);};
    draw(result.cameras[0]);
  } catch {
    if(token===stageGeneration)set('#mode','Text storyboard · artwork unavailable');
  }
}
function guard(fn) {return async event=>{event.preventDefault();try{set('#status','');await fn(event);}catch(e){
  if(e.message==='SIGN_IN'||e.message==='SESSION_REVOKED'){
    clearStage();state=null;$('#desk').hidden=true;$('#login').hidden=false;
  }
  set('#status',e.message);
}};}
$('#login').onsubmit=guard(async e=>{
  await send('login',Object.fromEntries(new FormData(e.target)));
  e.target.reset();await refresh();
});
$('#logout').onclick=guard(async()=>{
  await send('logout',{});state=null;clearStage();
  $('#desk').hidden=true;$('#login').hidden=false;
});
$('#refresh').onclick=guard(refresh);
$('#command').onsubmit=guard(async e=>{
  const {op,input}=Object.fromEntries(new FormData(e.target));
  const result=await send('action',{op,input:JSON.parse(input),revision:state.revision,key:crypto.randomUUID()});
  set('#result',JSON.stringify(result,null,2));
  if(op==='stageView')await stage(result.data);
  await refresh();
});
setInterval(async()=>{
  if(!stageId||document.hidden)return;
  const id=stageId;
  try { await send('action',{op:'stageView',input:{stage:id}}); }
  catch { if(stageId===id) {clearStage();set('#status','Stage access ended. Refresh workspace.');} }
},3000);
window.addEventListener('pagehide',clearStage);
refresh().catch(()=>{});
