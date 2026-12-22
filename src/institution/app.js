const root=document.querySelector('#institution');
const $=s=>root.querySelector(s);
const op=$('#operation'), player=$('#player'), video=$('video');
let state,token=0,monitor,url;
const label=s=>s.replace(/([a-z])([A-Z])/g,'$1 $2').replace(/^./,c=>c.toUpperCase());
const stringify=value=>JSON.stringify(value,null,2);
const schemas={
  uploadPart:'project description upload',discardUpload:'project uploadId',saveAlbum:'project collection title',
  applyArtist:'name evidence',decideArtist:'application accept reason',
  party:'kind name',invite:'party invitee',revokeInvite:'invite',enroll:'invite',
  mandate:'title members duration',approveMandate:'mandate',revokeMandate:'mandate',suspend:'actor',
  quote:'title cents',approveQuote:'quote',agreement:'project pool artistBps',approveAgreement:'agreement',
  prospect:'label title',advance:'opportunity',brief:'mandate label title goal',
  intakeAsset:'project credit description upload',mixStems:'project stems description',
  reviewAsset:'asset sha256 evidence accept',contributorCredit:'project name',confirmCredit:'credit confirm reference',
  stage:'project cameras cuts',stageView:'stage',submitAssessment:'project code sample',
  assess:'assessment digest decision duration reason score critical',reviewQualification:'qualification status reason',
  escalateTask:'job reason',reviewEscalation:'job reason',assign:'project qualification',tool:'job tool',
  acceptTask:'job',delegate:'duration',transfer:'successor',approveCheckpoint:'checkpoint tip',
  authorizeProject:'project duration',artistProfile:'bio',rejectEdition:'release pin reason',
  holdRelease:'release reason',appealHold:'release evidence',decideAppeal:'release upheld reason',
  failDelivery:'release digest reason',retryDelivery:'release',
  serviceCase:'issue',closeCase:'ticket resolution',processEvents:'event',
  returnWork:'project desk reason',acceptOrder:'project pin',listEdition:'project genre title album collection position cover art pin',
  license:'release pin start end territory composition recording visual sync',
  distribute:'release',receive:'release digest',withdrawEdition:'release',dispute:'release evidence',
  resolveCase:'claim upheld reason',library:'queue position preference',
  reconcile:'release',close:'statement',reverse:'statement reason',search:'term',reviewOutput:'project desk'
};
const inputs={
  S14:'job agreement start end cents',S01:'milestone target',S02:'lyrics notes writer publisher',
  S03:'reference cue transpose',S04:'rotate',S05:'asset consent slate',S06:'offset fade',
  S09:'harmonic',S07:'gain',S08:'peak',S12:'stage',S11:'grade clearance',S10:'treatment',
  S13:'focus',S15:'pin report'
};
const defaults={
  members:['artist','label','reviewer','producer','editor','icv','sponsor'],duration:3600000,
  cents:0,pool:100,artistBps:6000,code:'R6',score:0,critical:false,tool:'metadata-v1',action:'start',position:0,
  cameras:[{name:'Wide',x:0,z:9},{name:'Left',x:-1,z:8}],
  cuts:[{camera:'Wide',seconds:1,caption:'Intro'},{camera:'Left',seconds:1,caption:'Outro'}],
  queue:[],stems:[],notes:[48,55,60,57],writer:10000,publisher:0,transpose:0,rotate:0,
  target:1,offset:0,fade:120,harmonic:25,gain:90,peak:16000,grade:70,focus:0,territory:'US',
  art:0,accept:false,confirm:false,upheld:false
};
// Only offer records already scoped by the server for this role.
function references(key,project){
  const r=state.records;
  const refs={
    application:r.applications,collection:r.albums,uploadId:r.uploads,cover:r.media?.filter(a=>a.role==='artwork'),
    project:state.production?.map(p=>({id:p.project,title:p.title}))??r.projects,
    mandate:r.mandates,agreement:r.agreements,job:r.jobs,qualification:r.qualifications,
    assessment:r.assessments,invite:r.invites,order:r.orders,quote:r.quotes,opportunity:r.opportunities,
    party:r.parties,label:r.parties?.filter(p=>p.kind==='label'),asset:r.media,stage:r.stages,
    release:r.releases??r.rights??r.inbox,claim:r.claims,statement:r.statements,checkpoint:r.checkpoints,
    ticket:r.tickets,event:r.events
  };
  return (refs[key]??[]).filter(row=>!project||!row.project||row.project===project);
}
function fields(preset={}) {
  if(op.value==='library')preset={queue:state.queue,position:state.position,preference:state.preference};
  const area=$('#fields');
  area.replaceChildren();
  const desk=preset.desk??state.production?.find(p=>state.desks.some(d=>d.id===p.next && d.role===state.role))?.next;
  const keys=op.value==='produce'?'project desk '+(inputs[desk]??''):schemas[op.value]??'';
  for(const key of keys.split(' ').filter(Boolean)){
    const row=document.createElement('label');
    row.textContent=label(key)+(key==='upload'?(op.value==='uploadPart'?' · synthetic PNG or WAV; reselect same file after interruption':' · synthetic mono PCM16 WAV, 8 kHz, ≥2 s'):'');
    const initial=key==='position' && op.value==='listEdition'?1:key==='desk' && op.value==='produce'?desk:preset[key]??defaults[key];
    const el=document.createElement(Array.isArray(initial)?'textarea':'input');
    el.name=key;el.required=!['preference','album','collection','cover'].includes(key) && !(key==='title' && op.value==='listEdition');
    if(key==='upload')el.type='file';
    else if(['start','end'].includes(key)){
      el.type='datetime-local';
      const date=new Date(Date.now()+(key==='start'?120000:1200000));
      el.value=new Date(date-date.getTimezoneOffset()*60000).toISOString().slice(0,16);
    }else if(typeof initial==='boolean'){el.type='checkbox';el.required=false;}
    else if(Array.isArray(initial)){el.value=JSON.stringify(initial);el.rows=3;}
    else {if(typeof initial==='number')el.type='number';el.value=initial??'';}
    if(key==='desk' && op.value==='produce')el.readOnly=true;
    if(key==='duration')row.firstChild.textContent+=' (ms)';
    if(key==='start' && op.value==='license')el.value=new Date(Date.now()-new Date().getTimezoneOffset()*60000).toISOString().slice(0,16);
    const options=references(key,preset.project);
    if(options.length && !el.readOnly){
      const choices=document.createElement('datalist');
      choices.id='studio-options-'+key;
      for(const item of options){
        const title=item.title??item.name??item.status??item.state??item.type??key;
        choices.append(new Option(title,item.id));
      }
      el.setAttribute('list',choices.id);
      row.append(choices);
    }
    row.append(el);area.append(row);
  }
}
function stop(){
  clearInterval(monitor);
  video.pause();video.removeAttribute('src');video.load();
  if(url)URL.revokeObjectURL(url);
  url=null;player.hidden=true;
}
function clear(){
  token++;stop();state=null;op.replaceChildren();$('#login').reset();
  for(const id of ['result','records','audit','library','fields','productions','who','message'])$('#'+id).replaceChildren();
  $('#workspace').hidden=true;$('#entry').hidden=false;
}
async function send(path,body){
  const epoch=token;
  const response=await fetch('/enterprise/'+path,body===undefined?{}:{method:'POST',
    headers:{'Content-Type':'application/json','X-Enterprise-CSRF':state?.csrf??''},body:JSON.stringify(body)});
  const result=await response.json();
  if(epoch!==token)throw Error('Workspace changed');
  if(response.status===401)clear();
  if(!response.ok)throw Error(result.error==='PAYMENT_DISABLED'?'Payments and subscriptions are unavailable.':result.error);
  return result;
}
function guard(fn){
  return async event=>{
    event.preventDefault();$('#message').textContent='';
    try{await fn(event);}catch(error){$('#message').textContent=error.message;}
  };
}
function button(name,action){
  const el=document.createElement('button');el.textContent=name;el.onclick=guard(action);return el;
}
function showMedia(asset,frames,focus,release){
  stop();
  const data=Uint8Array.from(atob(asset.data),c=>c.charCodeAt(0));
  url=URL.createObjectURL(new Blob([data],{type:asset.type}));
  if(asset.type==='audio/midi'){
    const link=document.createElement('a');
    link.href=url;link.download='score.mid';link.click();
    return;
  }
  video.src=url;player.hidden=false;
  const canvas=$('canvas'), range=$('#player input');
  canvas.hidden=range.parentElement.hidden=!frames;
  $('#caption').textContent='';
  if(frames){
    range.value=focus;
    range.oninput=()=>{
      const frame=frames[range.value],ctx=canvas.getContext('2d');
      ctx.clearRect(0,0,128,72);ctx.strokeStyle='#c4f36e';
      for(const [i,[x,y]] of frame.vertices.entries())for(const bit of [1,2,4]){
        ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(...frame.vertices[i^bit]);ctx.stroke();
      }
      $('#caption').textContent=frame.camera+' · '+frame.caption;
    };
    range.oninput();
    monitor=setInterval(()=>request('monitor',{release}).catch(stop),750);
  }
  player.scrollIntoView({block:'center'});
  video.play().catch(()=>{});
}
async function request(name,input){
  const result=await send('action',{op:name,input,key:crypto.randomUUID(),revision:state.revision});
  return result.data;
}
function library(items){
  const area=$('#library');area.replaceChildren();
  if(!items.length)area.textContent='No eligible releases';
  for(const item of items){
    const row=document.createElement('article');
    row.textContent=item.title+' · '+item.artist+' · '+item.genre+' ';
    for(const film of [false,true])row.append(button(film?'Play video & record use':'Listen & record use',async()=>{
      const result=await request('play',{release:item.id,video:film,consent:true});
      await refresh();showMedia(result.asset,result.frames,result.focus,item.id);
    }));
    row.append(button(item.saved?'Remove from queue':'Add to queue',async()=>{
      const queue=item.saved?state.queue.filter(id=>id!==item.id):[...state.queue,item.id];
      await request('library',{queue,position:state.position??0,preference:state.preference});
      await refresh();
    }));
    area.append(row);
  }
}
async function refresh(){
  state=await send('state');
  $('#workspace').hidden=false;$('#entry').hidden=true;
  $('#who').textContent=[state.tenant,state.institution,state.role].join(' · ');
  $('#records').textContent=stringify({metrics:state.metrics,...state.records,queue:state.queue});
  $('#audit').textContent=stringify(state.audit??[]);
  const selected=op.value;
  op.replaceChildren(...state.allowed.filter(k=>!['play','monitor'].includes(k)).map(k=>new Option(label(k),k)));
  if(state.allowed.includes(selected))op.value=selected;
  fields();
  if(state.catalogue)library(state.catalogue);
  $('#productions').replaceChildren();
  for(const p of state.production??[]){
    const row=document.createElement('article'), list=document.createElement('ol');
    const heading=document.createElement('h3');heading.textContent=p.title+' · '+p.outputs.length+' / '+state.desks.length;row.append(heading);
    for(const d of state.desks){
      const item=document.createElement('li');
      const done=p.outputs.some(o=>o.id===d.id);
      item.className=done?'done':p.next===d.id?'current':'';
      item.textContent=(done?'✓ ':'')+d.id+' · '+d.name;
      if(p.next===d.id && d.role===state.role)item.append(button('Open desk',()=>{
        op.value='produce';fields({project:p.project,desk:d.id,pin:p.pin});op.focus();
      }));
      const output=p.outputs.find(o=>o.id===d.id);
      if(output?.type && state.allowed.includes('reviewOutput')){
        item.append(button(output.type==='audio/midi'?'Save MIDI':'Play '+output.type.split('/')[1],
          async()=>showMedia(await request('reviewOutput',{project:p.project,desk:d.id}))));
      }
      if(!done)item.append(document.createTextNode(' · '+d.role));
      list.append(item);
    }
    row.append(list);
    if(p.outputs.length===state.desks.length && !p.accepted && state.allowed.includes('acceptOrder')){
      row.append(button('Review acceptance',()=>{
        op.value='acceptOrder';fields({project:p.project,pin:p.pin});op.focus();
      }));
    }
    if(p.accepted && state.allowed.includes('listEdition') && !state.records.releases.some(r=>r.project===p.project && r.state!=='rejected')){
      row.append(button('Prepare catalogue entry',()=>{
        op.value='listEdition';fields({project:p.project,pin:p.pin});op.focus();
      }));
    }
    const detail=document.createElement('details'), summary=document.createElement('summary'), pre=document.createElement('pre');
    summary.textContent='Project references and outputs';pre.textContent=stringify(p);
    detail.append(summary,pre);row.append(detail);$('#productions').append(row);
  }
}
op.onchange=()=>fields();
$('#login').onsubmit=guard(async e=>{
  await send('login',Object.fromEntries(new FormData(e.target)));clear();e.target.reset();await refresh();
});
$('#logout').onclick=guard(async()=>{try{await send('logout',{});}finally{clear();}});
$('#refresh').onclick=guard(refresh);
$('#action').onsubmit=guard(async()=>{
  const input={};
  for(const el of $('#fields').querySelectorAll('input,textarea')){
    if(el.type==='file'){
      const file=el.files[0];
      if(file.size>1048576)throw Error('File too large');
      const bytes=new Uint8Array(await file.arrayBuffer());
      let raw='';
      for(const b of bytes)raw+=String.fromCharCode(b);
      const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
      Object.assign(input,{data:btoa(raw),sha256:Array.from(digest,b=>b.toString(16).padStart(2,'0')).join(''),
        role:'stem',format:'audio/wav',provenance:{source:'synthetic',reference:'studio-upload'}});
    }else input[el.name]=el.type==='checkbox'?el.checked:el.type==='number'?el.valueAsNumber:
      el.type==='datetime-local'?Date.parse(el.value):el.tagName==='TEXTAREA'?JSON.parse(el.value):el.value;
  }
  const name=op.value;
  let result;
  if(name==='discardUpload')input.upload=input.uploadId;
  if(name==='uploadPart'){
    const raw=atob(input.data);
    if(!raw.length)throw Error('Empty file');
    const file=$('#fields input[type=file]').files[0];
    const format=file.name.toLowerCase().endsWith('.png')?'image/png':'audio/wav';
    const prior=state.records.uploads.find(u=>u.project===input.project && u.digest===input.sha256);
    const epoch=token;
    for(let offset=prior?.bytes??0;offset<raw.length;offset+=4096){
      if(epoch!==token)throw Error('Workspace changed');
      const response=await send('action',{op:name,key:crypto.randomUUID(),revision:state.revision,
        input:{project:input.project,description:input.description,format,size:raw.length,offset,
          data:btoa(raw.slice(offset,offset+4096)),sha256:input.sha256}});
      state.revision=response.revision;
      result=response.data;
      $('#message').textContent=Math.min(offset+4096,raw.length)+' / '+raw.length+' bytes';
    }
  }else result=await request(name,input);
  await refresh();
  if(name==='reviewOutput')showMedia(result);
  else if(name==='search')library(result);
  $('#result').textContent=name==='reviewOutput'?result.sha256:stringify(result);
});
window.addEventListener('pagehide',clear);
function navigate(){
  clear();
  if(location.hash.split('/')[0]==='#studio')refresh().catch(error=>{
    if(error.message!=='SIGN_IN')$('#message').textContent=error.message;
  });
}
window.addEventListener('hashchange',navigate);
window.addEventListener('pageshow',e=>{if(e.persisted)navigate();});
navigate();
