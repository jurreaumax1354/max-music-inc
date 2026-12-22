import { resolveRoom } from '/listen/room-config.js';
const $ = selector => document.querySelector(selector);
const main = $('main'), audio = $('audio'), dialog = $('dialog'), search = $('.search input');
const translations={
  en:{home:'Home',browse:'Browse',library:'Library',playlists:'Playlists',disabled:'Payments and subscriptions are unavailable. No charge was made.'},
  ar:{home:'الرئيسية',browse:'استكشف',library:'المكتبة',playlists:'قوائم التشغيل',disabled:'المدفوعات والاشتراكات غير متاحة. لم يتم تحصيل أي مبلغ.'},
  es:{home:'Inicio',browse:'Explorar',library:'Biblioteca',playlists:'Listas',disabled:'Pagos y suscripciones no disponibles. No se realizó ningún cobro.'}
};
const preference=new URLSearchParams(location.search).get('lang')??navigator.language.split('-')[0];
const locale=Object.hasOwn(translations,preference)?preference:'en';
const messages=translations[locale];
const strings={
  es:['Buscar música','Iniciar sesión','Crear perfil','Alias','Contraseña','Cerrar','Resultados','Canciones','Novedades','Reintentar','No se pudo cargar la música','Sin resultados','Biblioteca','Listas','Clasificación local','Según tus géneros','Cola','Perfil','Reproducciones recientes','Estudio'],
  ar:['ابحث عن موسيقى','تسجيل الدخول','إنشاء حساب','الاسم المستعار','كلمة المرور','إغلاق','نتائج البحث','المقاطع','الإصدارات الجديدة','إعادة المحاولة','تعذر تحميل الموسيقى','لا توجد نتائج','المكتبة','قوائم التشغيل','الترتيب المحلي','حسب الأنواع المحفوظة','قائمة الانتظار','الملف الشخصي','الاستماع الأخير','الاستوديو']
};
const tr=(i,fallback)=>strings[locale]?.[i]??fallback;
const rtl=locale==='ar';
document.documentElement.dir=rtl?'rtl':'ltr';
search.placeholder=tr(0,search.placeholder);
search.setAttribute('aria-label',tr(0,'Search music'));
dialog.setAttribute('aria-labelledby','dialog-heading');
main.tabIndex=-1;

$('nav').lang=locale;
$('nav').dir=locale==='ar'?'rtl':'ltr';
const paths = {
  cube:'M12 2 2 7v10l10 5 10-5V7L12 2ZM2 7l10 5 10-5M12 12v10M7 4.5l10 5',
  reset:'M4 11a8 8 0 1 1 2 7M4 4v7h7',
  home: 'M3 10 12 3l9 7v11h-6v-7H9v7H3Z',
  browse: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  library: 'M4 4v16M9 4v16M14 5l6 15',
  playlists: 'M3 6h12M3 11h12M3 16h7M19 5v12a3 3 0 1 1-3-3h3',
  search: 'M21 21l-5-5M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0',
  heart: 'M20.5 5.5a5.3 5.3 0 0 0-7.5 0l-1 1-1-1a5.3 5.3 0 1 0-7.5 7.6L12 21l8.5-7.9a5.4 5.4 0 0 0 0-7.6Z',
  play:'M6 3.8v16.4L20 12Z', pause:'M6 4h4v16H6zM14 4h4v16h-4z',
  prev:'M18 5 8 12l10 7zM5 5h1v14H5z', next:'M6 5l10 7-10 7zM18 5h1v14h-1z',
  right:'m9 5 7 7-7 7', left:'m15 5-7 7 7 7', up:'m5 15 7-7 7 7', down:'m5 9 7 7 7-7',
  volume:'M3 9h4l5-5v16l-5-5H3zM16 8q4 4 0 8M19 5q7 7 0 14',
  silent:'M3 9h4l5-5v16l-5-5H3zM16 9l6 6M22 9l-6 6',
  plus:'M5 12h14M12 5v14', close:'M5 5l14 14M5 19 19 5',
  user:'M4 21a8 7 0 0 1 16 0M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
  wave:'M2 10v4M6 6v12M10 3v18M14 8v8M18 5v14M22 10v4',
  repeat:'m16 2 4 4-4 4M20 6H7a4 4 0 0 0-4 4M8 22l-4-4 4-4M4 18h13a4 4 0 0 0 4-4',
  shuffle:'M3 6h2c6 0 7 12 13 12h3m-3-3 3 3-3 3M3 18h2q2 0 4-3m6-8q1-1 3-1h3m-3-3 3 3-3 3',
};
const icon = key => `<svg viewBox="0 0 24 24" aria-hidden="true" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" fill="${['play','pause','next','prev'].includes(key)?'currentColor':'none'}"><path d="${paths[key]}"/></svg>`;
const esc = text => String(text).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const btn = (action,label,image,id='',cls='',text='') =>
  `<button type="button" data-do="${action}" data-id="${esc(String(id))}" aria-label="${esc(label)}" title="${esc(label)}" class="${cls}">${image?icon(image):''}${text}</button>`;
const clock = s => Math.floor(s/60).toLocaleString(locale)+':'+String(Math.floor(s%60)).padStart(2,'0');
const empty = text => `<div class="empty">${text}</div>`;
const heading = (title,link='') => `<div class="heading"><h2>${title}</h2>${link ? `<a class="more" href="#${link}">View all ${icon('right')}</a>`:''}</div>`;
const label = { restricted:'Restricted', incomplete:'Incomplete', unavailable:'Unavailable' };
const tag = state => label[state] ? `<span class="badge">${label[state]}</span>` : '';
const artwork=r=>r.cover?'/listen/cover?id='+encodeURIComponent(r.id):'/listen/art/'+r.art;
const photo = r => `<img src="${artwork(r)}" alt="" width="300">`;
const relLink = r => '#release/'+r.id;
const mini = t => `<div class="mini">${photo(t.release)}<div><a class="title" href="#track/${t.id}">${esc(t.title)}</a><span class="small">${esc(t.release.artist)}</span></div></div>`;
let releases=[], tracks=[], listener, csrf, current, queue=[], slide=0, shuffled=false, genre='All';
let pendingTrack, afterLogin, toastTimer, version, generation=0;
const track = id => tracks.find(t => t.id === id);
const list = id => listener?.lists.find(l => l.id === id);
const featured = () => releases.slice(0,4);
const findQueue = () => queue.map(track).filter(Boolean);
const now = () => track(current);
function toast(text) {
  $('#toast').hidden=false;
  $('#toast').textContent=text;
  clearTimeout(toastTimer);
  toastTimer=setTimeout(()=>$('#toast').hidden=true,4000);
}
let recent=[], chart=[], revision, resume, usageConsent, writes=Promise.resolve(), saving;
function api(body) {
  if (!body) return request();
  const token=csrf;
  const next=writes.then(()=>{
    if (token!==csrf) throw Object.assign(Error('Session changed'),{status:403});
    return request({...body,revision});
  });
  writes=next.catch(()=>{});
  return next;
}
async function request(body) {
  const response = await fetch('/listen/'+(body?'action':'state'), body ? {
    method:'POST', keepalive:body.action==='context', headers:{'Content-Type':'application/json','X-Listener-CSRF':csrf??''}, body:JSON.stringify(body),
  }:{cache:'no-store'});
  if (!response.ok) throw Object.assign(Error('Request failed'),{status:response.status});
  const next=response.headers.get('X-Listener-Revision');
  if (next) revision=next;
  return response.json();
}

function save(id, release=false, cls='') {
  const active = listener?.[release?'releases':'tracks'].includes(id);
  const kind = release?'release':'track';
  return btn(kind, (active?'Unsave ':'Save ')+kind, 'heart',id,cls+(active?' saved':''));
}
function playBtn(t, full=false) {
  if (!t?.version) return tag(t?.state??'unavailable');
  const playing = t.id===current && !audio.paused;
  const name = playing?'Pause':'Play';
  return btn('play',name+' '+t.title,playing?'pause':'play',t.id,full?'pill':'play',full?(playing?'Pause':'Play preview'):'');
}
function cards(items, home=false) {
  if (!items.length) return empty('No releases here yet.');
  return `<div class="grid ${home?'home-grid':''}">${items.map(r=>`<div class="card">
    <div class="art"><a href="${relLink(r)}" aria-label="Open ${esc(r.title)}">${photo(r)}</a>${playBtn(r.tracks[0])}</div>
    <a class="title" href="${relLink(r)}">${esc(r.title)}</a>
    <span class="small ell">${esc(r.artist)}</span></div>`).join('')}</div>`;
}
let visible=[];
function rows(items, playlist) {
  visible=items;
  if (!items.length) return empty('No tracks here yet. <a href="#browse">Browse music</a>');
  return items.map((t,i)=>`<div class="track">
    <span class="index">${t.id===current&&!audio.paused?icon('wave'):String(i+1).padStart(2,'0')}</span>
    ${mini(t)}<a class="release small ell" href="${relLink(t.release)}">${esc(t.release.title)}</a>
    <time>${clock(t.duration/1000)}</time>
    ${playlist ? (i?btn('up','Move up','up',t.id):'')+(i<items.length-1?btn('down','Move down','down',t.id):'')+btn('remove','Remove from playlist','close',t.id)
    : save(t.id)+btn('add','Add to playlist','plus',t.id)}
    ${t.version?btn('play','Play or pause '+t.title,t.id===current&&!audio.paused?'pause':'play',t.id):tag(t.state)}
  </div>`).join('');
}
let room;
function enterRoom(r,fromRelease=false) {
  if (!r || resolveRoom(releases)?.release!==r) return '';
  return `<a class="pill room-entry" href="#room${fromRelease?'/'+r.id:''}">${icon('cube')} Artist room</a>`;
}
function roomPage(id) {
  const active=resolveRoom(releases);
  const back=releases.find(r=>r.id===id);
  const exit=`<a class="room-exit" href="${back?relLink(back):'#home'}">${icon('left')} Back to ${back?'release':'Home'}</a>`;
  if (!active) return exit+empty('Artist room unavailable. Check release availability.');
  const {config,release}=active;
  const go=relLink(release);
  return `<article class="room">
    <div class="room-line">${exit}<span class="room-mode">Loading room…</span></div>
    <div class="room-line"><div><div class="tag">${esc(release.artist)} · Artist room</div>
      <h1 tabindex="-1">${esc(config.title)}</h1></div>
      <button class="pill secondary room-toggle" hidden>2D view</button></div>
    <div class="room-panel" hidden>
      <canvas tabindex="0" role="group" aria-label="Explore ${esc(config.title)}" aria-describedby="room-help"></canvas>
      <a class="room-surface" href="${go}" aria-label="Open ${esc(release.title)} release"><span>${icon('right')}</span></a>
    </div>
    <div class="room-controls" hidden>
      <div class="turns">${[['ArrowLeft','left','Move left'],['ArrowUp','up','Move closer'],['Home','reset','Reset view'],['ArrowDown','down','Move back'],['ArrowRight','right','Move right']]
        .map(([key,name,label])=>`<button data-step="${key}" aria-label="${label}" title="${label}">${icon(name)}</button>`).join('')}</div>
      <output aria-live="polite"></output>
      <span id="room-help">Swipe or use arrow keys · Home to reset</span>
    </div>
    <div class="room-list" hidden><h2>Featured release</h2><a class="pill" href="${go}">${esc(release.title)} ${icon('right')}</a></div>
    <div class="room-line"><span class="room-status" role="status"></span><a href="${go}">Open ${esc(release.title)} →</a></div>
    </article>`;
}
function closeRoom() {
  room?.dispose?.();
  room=null;
}
function startRoom(root,active) {
  const instance={root,key:active.key};
  room=instance;
  root.querySelector('h1').focus({preventScroll:true});
  import('/listen/room.js').then(({mountRoom})=>{
    if (room===instance) instance.dispose=mountRoom(root,active);
  }).catch(()=>{
    root.querySelector('.room-mode').textContent='2D view';
    root.querySelector('.room-list').hidden=false;
    root.querySelector('.room-status').textContent='3D could not load.';
  });
}
window.addEventListener('pagehide',closeRoom);
window.addEventListener('storage',e=>{
  if(e.key==='mm-listener-session-changed') {
    stop();
    refresh().catch(()=>{closeRoom();stop();});
  }
});
window.addEventListener('pageshow',e=>{
  if(e.persisted && route()[0]==='room') refresh().catch(()=>{location.hash='home';});
});

function home() {
  const r=featured()[slide];
  return `<section class="hero">
    <img src="${slide?artwork(r):'/listen/art/0'}" alt="">
    <div class="copy"><div class="tag">${icon('wave')} Featured release</div>
    <h1><a href="${relLink(r)}">${esc(r.title)}</a></h1>
    <div class="metadata">${r.album?'<a href="#album/'+r.id+'">'+esc(r.album)+'</a> · ':''}<a href="#artist/${r.id}"><b>${esc(r.artist)}</b></a><i class="dot"></i>${r.type.toUpperCase()}<i class="dot"></i>${esc(r.genre)}</div>
    <div class="actions">${playBtn(r.tracks[0],true)}${save(r.id,true,'circle')}${enterRoom(r)}</div></div>
    <div class="slides flex"><div class="flex dashes">${featured().map((_,i)=>btn('slide','Feature '+(i+1),'',i,i===slide?'current':'')).join('')}</div>
    ${btn('back','Previous feature','left','','circle')}${btn('forward','Next feature','right','','circle')}</div></section>
    ${heading(tr(8,'New releases'),'browse')}${cards(releases.slice(1,7),true)}
    ${heading('Top tracks','tracks')}<div class="cols">${rows(tracks.slice(0,6))}</div>`;
}
let sleeve;
function albumCover(r) {
  const eligible=r.tracks.every(t=>t.version);
  const key=eligible?[r.id,r.art,...r.tracks.map(t=>t.version)].join(':'):'';
  return `<div class="coverbox" data-key="${key}">
    <img src="${artwork(r)}" alt="${esc(r.title)} album cover">
    ${eligible?`<button class="show3d" data-do="sleeve">${icon('cube')} View in 3D</button>
    <span class="cover-status" role="status"></span>`:''}</div>`;
}

function closeSleeve(message='',software=false) {
  if (!sleeve) return;
  const {root,dispose}=sleeve;
  sleeve=null;
  dispose?.();
  root.querySelector('.stage')?.remove();
  root.closest('.detail')?.classList.remove('explore');
  const button=root.querySelector('.show3d');
  button.hidden=false;
  button.disabled=false;
  button.dataset.do=software?'software':'sleeve';
  button.innerHTML=icon('cube')+(software?'Use software 3D':'View in 3D');
  root.querySelector('.cover-status').textContent=message;
  if (root.isConnected) button.focus({preventScroll:true});
}

async function openSleeve(software) {
  const root=$('.coverbox');
  if (!root?.dataset.key || sleeve) return;
  const image=root.querySelector('img'), status=root.querySelector('.cover-status');
  const pending={root};
  sleeve=pending;
  root.querySelector('.show3d').disabled=true;
  status.textContent='Loading artwork…';
  try {
    const [{mount}]=await Promise.all([import('/listen/sleeve.js'),image.decode()]);
    if (sleeve!==pending) return;
    status.textContent='';
    root.querySelector('.show3d').hidden=true;
    root.closest('.detail').classList.add('explore');
    const stage=document.createElement('div');
    stage.className='stage';
    stage.style.setProperty('--art','url("'+image.src+'")');
    stage.innerHTML=`<div class="view-label">${icon('cube')} ${software?'Software 3D':'WebGL'}</div>
      <button class="flat" data-do="flat">2D cover</button>
      <canvas tabindex="0" role="group" aria-label="${esc(image.alt)} in 3D" aria-describedby="rotate-help"></canvas>
      <div class="turns">${[['ArrowLeft','left'],['ArrowUp','up'],['Home','reset'],['ArrowDown','down'],['ArrowRight','right']]
        .map(([key,name])=>`<button data-turn="${key}" aria-label="${key==='Home'?'Reset rotation':'Rotate '+name}">${icon(name)}</button>`).join('')}</div>
      <span id="rotate-help">Drag or use arrow keys · Home to reset</span>`;
    root.append(stage);
    pending.dispose=mount(root,software,closeSleeve);
    stage.querySelector('canvas').focus({preventScroll:true});
  } catch {
    if (sleeve===pending) closeSleeve('3D could not load. Showing 2D.');
  }
}
window.addEventListener('pagehide',()=>closeSleeve());

function detail(r,t) {
  if (!r) return empty('Release unavailable.');
  const first=t||r.tracks[0];
  const notes={ restricted:'Preview restricted. This recording has no current permission for playback here.',
    incomplete:'Incomplete release. Audio has not been provided.',unavailable:'This recording is currently unavailable.' };
  return `<section class="detail">${t?photo(r):albumCover(r)}<div><div class="tag">${t?'Recording':r.type}</div>
    <h1>${esc(first===t?t.title:r.title)}</h1>
    <div class="metadata">${r.album?'<a href="#album/'+r.id+'">'+esc(r.album)+'</a> · ':''}<a href="#artist/${r.id}"><b>${esc(r.artist)}</b></a><i class="dot"></i>${esc(r.genre)}<i class="dot"></i>${t?clock(t.duration/1000):r.tracks.length+' track'+(r.tracks.length===1?'':'s')}</div>
    <p>${t?`Track ${t.position} on <a href="${relLink(r)}">${esc(r.title)}</a> · `:''}Synthetic preview</p>
    <div class="actions">${playBtn(first,true)}${save(t?t.id:r.id,!t,'circle')}${t?btn('add','Add to playlist','plus',t.id,'circle'):enterRoom(r,true)}</div>
    ${first.version?'':'<p>'+notes[first.state]+'</p>'}</div></section>
    ${heading('Track list')}${rows(r.tracks.map(item=>track(item.id)))}`;
}
function playlists(id) {
  if (id) {
    const p=list(id);
    if (!p) return empty('Playlist unavailable.');
    return `<section class="section"><div class="tag">Playlist</div><h1>${esc(p.title)}</h1>
      <div class="actions">${btn('pick','Add tracks','plus','','pill','Add tracks')}${btn('rename','Rename playlist','',id,'pill secondary','Rename')}${btn('delete','Delete playlist','',id,'pill secondary','Delete')}</div></section>`+
      rows(p.tracks.map(track).filter(Boolean),p);
  }
  return heading(tr(13,'Your playlists'))+btn('new','New playlist','plus','','pill','New playlist')+
    '<br>'+ (listener.lists.map(p=>`<a class="list-link" href="#playlists/${p.id}">${icon('playlists')}${esc(p.title)}<span class="small">${p.tracks.length} tracks</span>${icon('right')}</a>`).join('')||empty('Create your first playlist to collect tracks.'));
}
function page(route,id) {
  visible=[];
  if (!releases.length) return empty('No synthetic releases available.');
  if(route==='album'){
    const selected=releases.find(r=>r.id===id);
    if(!selected?.album)return empty('Album unavailable');
    return heading(esc(selected.album))+rows(tracks.filter(t=>t.release.artistId===selected.artistId && t.release.collection===selected.collection && t.release.album===selected.album).sort((a,b)=>a.release.position-b.release.position));
  }
  if(route==='payments')return empty('<span lang="'+locale+'" dir="auto">'+messages.disabled+'</span>');
  if (route==='search') {
    const q=search.value.trim().toLowerCase();
    const match = r => (r.title+' '+r.artist+' '+r.genre+' '+(r.album??'')).toLowerCase().includes(q);
    const eligible = t => Boolean(t.version);
    const albums=releases.filter(r=>match(r) && r.tracks.some(eligible));
    const results=tracks.filter(t=>eligible(t) && (match(t.release)||t.title.toLowerCase().includes(q)));
    return heading(tr(6,'Search results'))+(results.length?
      (albums.length?heading('Releases')+cards(albums):'')+heading(tr(7,'Tracks'))+rows(results):
      empty(tr(11,'No matches')+' · '+esc(search.value)));
  }
  if (route==='browse') {
    const genres=['All',...new Set(releases.map(r=>r.genre))];
    const items=releases.filter(r=>genre==='All'||r.genre===genre);
    const studioLink=institution?'<a class="pill secondary" href="#studio">Institution releases · Studio</a>':'';
    const favorites=new Set(releases.filter(r=>listener?.releases.includes(r.id)).map(r=>r.genre));
    const suggestions=items.filter(r=>r.tracks.some(t=>t.version)&&favorites.has(r.genre)&&!listener.releases.includes(r.id));
    const ranked=chart.map(track).filter(t=>t && items.includes(t.release));
    return heading(messages.browse)+studioLink+
      (ranked.length?heading(tr(14,'Local chart'))+rows(ranked):'')+
      (suggestions.length?heading(tr(15,'Based on saved genres'))+cards(suggestions):'')+'<div class="chips">'+genres.map(g=>btn('genre',g,'',g,'pill'+(genre===g?'':' secondary'),esc(g))).join('')+'</div>'+cards(items);
  }
  if(route==='artist'){
    const selected=releases.find(r=>r.id===id);
    if(!selected)return empty('Artist unavailable');
    const albums=releases.filter(r=>selected.artistId?r.artistId===selected.artistId:
      !r.artistId && r.artist===selected.artist);
    return heading(esc(selected.artist))+'<p>'+esc(selected.bio??'')+'</p>'+cards(albums);
  }
  if (route==='room') return roomPage(id);
  if (route==='release') return detail(releases.find(r=>r.id===id));
  if (route==='track') return detail(track(id)?.release,track(id));
  if (route==='tracks') return heading('All tracks')+rows(tracks);
  if (route==='queue') return heading(tr(16,'Play queue'))+rows(findQueue());
  if (['library','playlists'].includes(route)&&!listener)
    return empty('<h2>Sign in to your '+route+'</h2><p>Keep your favorite music together in this local preview.</p>'+btn('login','Sign in','','','pill','Sign in'));
  if (route==='library') return heading(tr(12,'Your library'))+
    (recent.length?heading(tr(18,'Recent previews'))+rows(recent.map(track).filter(Boolean)):'')+
    heading('Saved releases')+
    cards(releases.filter(r=>listener.releases.includes(r.id)))+heading('Saved tracks')+rows(listener.tracks.map(track).filter(Boolean));
  if (route==='playlists') return playlists(id);
  return home();
}
const route = () => (location.hash.slice(1)||'home').split('/');
const institution = $('#institution');
function render() {
  const [view,id]=route();
  $('nav').innerHTML=Object.entries({home:messages.home,browse:messages.browse,library:messages.library,playlists:messages.playlists,...(institution?{studio:tr(19,'Studio')}:{})})
    .map(([key,name])=>`<a ${view===key?'aria-current="page"':''} class="${view===key?'selected':''}" href="#${key}">${icon(key==='studio'?'wave':key)}${name}</a>`).join('');
  $('#account').innerHTML=btn(listener?'profile':'login', listener?tr(17,'Listener profile'):tr(1,'Sign in'),'user','','pill secondary',
    listener?`<span class="ell">${esc(listener.name)}</span>`:tr(1,'Sign in'));
  const active=view==='room' && resolveRoom(releases);
  if (room && active?.key===room.key && room.route===location.hash) return player();
  closeRoom();
  if (institution) {
    institution.hidden=view!=='studio';
    main.hidden=!institution.hidden;
    if (main.hidden) {
      closeSleeve();
      audio.pause();
      $('footer').hidden=true;
      return;
    }
  }
  const focus=document.activeElement;
  const content=page(view,id);
  if (sleeve && (view!=='release'|| !content.includes('data-key="'+sleeve.root.dataset.key+'"'))) closeSleeve();
  main.innerHTML=content+'<div class="synthetic">'+icon('wave')+'Synthetic catalog · Local previews only</div>';
  if (active) {
    startRoom($('.room'),active);
    room.route=location.hash;
  }
  if (sleeve) {
    $('.coverbox').replaceWith(sleeve.root);
    if (sleeve.dispose) $('.detail').classList.add('explore');
    if (sleeve.root.contains(focus)) focus.focus({preventScroll:true});
  }
  player();
}
$('#glass').innerHTML=icon('search');
window.onhashchange=()=>{
  if (route()[0]!=='search') search.value='';
  const leavingRoom=Boolean(room);
  render();
  if (leavingRoom) $('.room-entry')?.focus({preventScroll:true});
  if (!leavingRoom && document.activeElement!==search && !main.hidden) main.focus({preventScroll:true});
  scrollTo(0,0);
};
search.oninput=()=>{
  location.hash=search.value?'search':'home';
  render();
};
window.onkeydown=e=>{
  if (e.key==='/' && !dialog.open && !institution?.contains(e.target) && document.activeElement!==search) { e.preventDefault(); search.focus(); }
};

function stop() {
  audio.pause();
  version=null;
  audio.removeAttribute('src');
  audio.load();
}
async function refresh(quiet=false) {
  await writes;
  const ticket=++generation;
  const data=await api();
  if (ticket!==generation) return;
  if (quiet && JSON.stringify(data.chart)===JSON.stringify(chart) && JSON.stringify(data.recent)===JSON.stringify(recent) && data.csrf===csrf && JSON.stringify(data.listener)===JSON.stringify(listener) && JSON.stringify(data.releases)===JSON.stringify(releases)) return;
  const switched=data.csrf!==csrf;
  usageConsent=data.usageConsent;
  revision=data.revision;
  recent=data.recent;
  chart=data.chart??[];
  const previous=listener?.name;
  csrf=data.csrf;
  listener=data.listener;
  releases=data.releases;
  tracks=releases.flatMap(r=>r.tracks.map(t=>({...t,release:r})));
  if (!track(current) && version) stop();
  if (!track(current)) current=tracks.find(t=>t.version)?.id;
  if (!queue.length) queue=tracks.filter(t=>t.version).map(t=>t.id);
  if (switched || (previous && previous!==listener?.name)) {
    closeSleeve();
    closeRoom();
    clearTimeout(saving);
    pendingTrack=null;
    resume=data.context?.resume;
    const prefs=data.context?.preferences;
    shuffled=prefs?.shuffle??false;
    audio.loop=prefs?.repeat??false;
    audio.volume=prefs?.volume??0.8;
    audio.muted=prefs?.muted??false;
    $('#volume').value=audio.volume;
    $('#volume').style.setProperty('--p',audio.volume*100+'%');
    stop();
    dialog.close();
    queue=tracks.filter(t=>t.version).map(t=>t.id);
    current=queue[0];
    if (resume) {
      queue=resume.queue;
      current=resume.current;
    }
  }
  if (resume && now()?.version!==resume.version) resume=null;
  if (version && now()?.version!==version) {
    stop();
    toast('This preview is no longer available.');
  }
  render();
}
function player() {
  $('footer').hidden=main.hidden || !now();
  if (!now()) return;
  $('#now').innerHTML=mini(now())+save(current);
  $('#controls').innerHTML=btn('shuffle','Shuffle','shuffle','','extra'+(shuffled?' active':''))+
    btn('prev','Previous track','prev')+btn('toggle',audio.paused?'Play':'Pause',audio.paused?'play':'pause','','play')+
    btn('next','Next track','next')+btn('repeat','Repeat track','repeat','','extra'+(audio.loop?' active':''));
  $('[data-do=queue]').innerHTML=icon('playlists');
  $('[data-do=mute]').innerHTML=icon(audio.muted?'silent':'volume');
  $('#duration').textContent=clock(now().duration/1000);
  tick();
}
function tick() {
  const elapsed=resume?.position??audio.currentTime;
  $('#elapsed').textContent=clock(elapsed);
  $('#seek').value=resume ? elapsed*100000/now().duration : audio.duration ? elapsed/audio.duration*100 : 0;
  $('#seek').style.setProperty('--p',$('#seek').value+'%');
}
function remember() {
  if (!listener) return;
  const preferences={volume:audio.volume, muted:audio.muted, shuffle:shuffled, repeat:audio.loop};
  const saved=version && audio.readyState && !audio.ended ?
    {current, version, position:audio.currentTime, queue:findQueue().filter(t=>t.version).map(t=>t.id)} : undefined;
  return api({action:'context', preferences, resume:saved}).catch(errorMessage);
}
function schedule() {
  clearTimeout(saving);
  saving=setTimeout(remember,200);
}
audio.ontimeupdate=tick;
audio.onseeked=schedule;
window.addEventListener('pagehide',()=>{ if (listener && version) remember(); });
setInterval(()=>{ if (!audio.paused) remember(); },5000);
$('#seek').oninput=()=>{
  if (audio.duration && version) audio.currentTime=audio.duration*$('#seek').value/100;
  tick();
};
$('#volume').oninput=()=>{
  audio.volume=Number($('#volume').value);
  audio.muted=!audio.volume;
  if (listener) schedule();
  $('#volume').style.setProperty('--p',audio.volume*100+'%');
  player();
};
$('#volume').oninput();
function failedAudio() {
  if (!version) return;
  stop();
  toast('Playback unavailable. Check your session or try another preview.');
  refresh().catch(()=>player());
}
audio.onerror=failedAudio;
audio.onpause=audio.onplay=()=>{ if (tracks.length) render(); if (version) schedule(); };
audio.onended=()=>advance(1);
async function play(id, changeQueue=false) {
  if (!listener) return auth(false,()=>play(id,changeQueue));
  if (id===current && !audio.paused) return audio.pause();
  if (changeQueue) queue=(visible.some(t=>t.id===id)?visible:tracks).filter(t=>t.version).map(t=>t.id);
  try {
    const old=track(id)?.version, token=csrf;
    await refresh();
    const t=track(id);
    if (token!==csrf || !listener || !t?.version || t.version!==old) return toast('Preview unavailable. Please select again.');
    if (current!==id || version!==t.version) {
      current=id;
      version=t.version;
      audio.src='/listen/audio?id='+t.version;
      if (resume?.current===id && resume.version===version) audio.currentTime=resume.position;
      resume=null;
    }
    await audio.play();
  } catch (err) {
    if (err.name!=='AbortError') {
      if (version) failedAudio();
      else toast('Cannot start this preview.');
    }
  }
}
function advance(step) {
  const ids=findQueue().filter(t=>t.version).map(t=>t.id);
  if (!ids.length) return toast('No playable tracks in the queue.');
  const index=ids.indexOf(current);
  const jump=shuffled&&ids.length>1?1+Math.floor(Math.random()*(ids.length-1)):step;
  const id=ids[(index+jump+ids.length)%ids.length];
  if (id===current) audio.currentTime=0;
  if (id!==current||audio.paused) play(id);
}
// A browser may buffer a whole local WAV. Recheck while playing and discard stale buffers.
let checking=false;
setInterval(async ()=>{
  if (checking || (!institution && !listener && !sleeve && !room)) return;
  checking=true;
  try { await refresh(true); } catch { if(room) {closeRoom(); location.hash='home';} closeSleeve(); stop(); toast('Connection lost. Preview stopped.'); }
  finally { checking=false; }
},3000);

function modal(title,content) {
  dialog.innerHTML=btn('close',tr(5,'Close'),'close','','close')+'<div class="tag">MAX MUSIC INC.</div><h2 id="dialog-heading">'+title+'</h2>'+content+'<p class="error" role="alert"></p>';
  if (!dialog.open) dialog.showModal();
}
function auth(create=false, callback) {
  afterLogin=callback;
  const switchLabel=create?tr(1,'Sign in'):tr(2,'Create local listener');
  const text=create?tr(2,'Create listener'):tr(1,'Sign in');
  modal(text,`<p>${locale==='ar'?'معاينات تجريبية فقط. استخدم اسماً مستعاراً وكلمة مرور خاصة بالاختبار.':locale==='es'?'Solo pruebas. Usa un alias ficticio y una contraseña única de prueba.':'Synthetic previews only. Use a made-up alias and a unique local test passphrase.'}</p>
    <form data-form="${create?'create':'login'}"><label>${tr(3,'Listener alias')}
    <input required name="name" pattern="[a-z][a-z0-9\\-]{2,23}" placeholder="3–24 lowercase letters, digits or dashes" autocomplete="off"></label>
    <label>${tr(4,'Passphrase')}<input type="password" name="password" placeholder="16–128 characters" required minlength="16" maxlength="128" autocomplete="${create?'new':'current'}-password"></label>
    <button class="pill">${text}</button></form>`+
    btn(create?'login':'create',switchLabel,'','','link',switchLabel));
}
function editList(id) {
  modal(id?'Rename playlist':'New playlist',`<form data-form="${id?'rename':'new'}" data-id="${id||''}">
    <label>Playlist name<input required maxlength="60" name="title" value="${esc(list(id)?.title??'')}"></label>
    <button class="pill">${id?'Save changes':'Create playlist'}</button></form>`);
}
function errorMessage(err) {
  let text='Could not complete that action. Please try again.';
  if (err.status===401) text='Check your alias and passphrase, or choose another alias when creating a listener.';
  if (err.status===403) text='Session changed. Please sign in again.';
  if (err.status===409) {
    text='Library changed. Refreshing before you try again.';
    refresh().catch(()=>stop());
  }
  if (err.status===400) text='Check the name or track selection and try again.';
  if (dialog.open) $('dialog .error').textContent=text;
  else toast(text);
  if (err.status===401||err.status===403) refresh().catch(()=>stop());
}
async function update(body) {
  const result=await api(body);
  generation++;
  listener=result;
  dialog.close();
  render();
}
dialog.onsubmit=async e=>{
  e.preventDefault();
  const form=e.target, action=form.dataset.form;
  const params=Object.fromEntries(new FormData(form));
  try {
    if (action==='login'||action==='create') {
      await api({action,...params});
      dialog.close();
      await refresh();
      const cb=afterLogin;
      afterLogin=null;
      cb?.();
    } else {
      await update({action,...params,id:form.dataset.id});
      const id=action==='new'?listener.lists.at(-1).id:form.dataset.id;
      if (pendingTrack) await update({action:'add',id,track:pendingTrack});
      pendingTrack=null;
      location.hash='playlists/'+id;
    }
  } catch(err) { errorMessage(err); }
};
async function act(action,id) {
  const playlist=route()[1];
  switch(action) {
    case 'close': return dialog.close();
    case 'sleeve': return openSleeve(false);
    case 'software': return openSleeve(true);
    case 'flat': return closeSleeve();
    case 'profile': return modal('Listener profile','<p>Navigation language (does not change playback region): <a href="?lang=en">English</a> · <a href="?lang=es">Español</a> · <a href="?lang=ar">العربية</a></p><p>Signed in as <strong>'+esc(listener.name)+'</strong></p><p>'+listener.tracks.length+' saved tracks · '+listener.lists.length+' playlists</p>'+btn('logout','Sign out','','','pill','Sign out')+
      '<h3>Listening continuity</h3><p>Queue, position and playback settings are saved locally. Resume requires a new playback check.</p>'+
      btn('export','Export library','','','pill secondary','Export library')+
      (usageConsent===undefined?'':'<p>'+btn('usage-consent','Toggle synthetic reporting','','','pill secondary',
        usageConsent?'Turn off fixture reporting':'Allow fixture reporting')+'</p>')+
      '<p>'+btn('confirmClose','Deactivate','','','pill secondary','Deactivate')+' '+btn('confirmDelete','Request deletion','','','pill secondary','Request deletion')+'</p>');
    case 'usage-consent':
      await api({action,enabled:!usageConsent});
      dialog.close();
      return refresh();
    case 'export': {
      const data=await api({action:'export'});
      const link=document.createElement('a');
      link.href=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:'application/json'}));
      link.download='listener.json';
      link.click();
      setTimeout(()=>URL.revokeObjectURL(link.href),1000);
      return;
    }
    case 'confirmClose': case 'confirmDelete':
      return modal(action==='confirmClose'?'Deactivate account?':'Request deletion?',
        '<p>This stops access across sessions. Local data is retained for review. You cannot undo this here.</p>'+
        btn(action==='confirmClose'?'deactivate':'requestDeletion','Confirm','','','pill','Confirm'));
    case 'login': return auth(false,dialog.open?afterLogin:null);
    case 'create': return auth(true,afterLogin);
    case 'deactivate': case 'requestDeletion': case 'logout':
      clearTimeout(saving);
      await api({action});
      stop();
      try { localStorage.setItem('mm-listener-session-changed',crypto.randomUUID()); } catch {}
      dialog.close();
      location.hash='home';
      return refresh();
    case 'slide': slide=Number(id);return render();
    case 'forward': case 'back':
      slide=(slide+(action==='forward'?1:-1)+featured().length)%featured().length;
      return render();
    case 'genre': genre=id;return render();
    case 'play': return play(id,true);
    case 'toggle': return play(current);
    case 'next': return advance(1);
    case 'prev': return advance(-1);
    case 'shuffle': shuffled=!shuffled;schedule();return player();
    case 'repeat': audio.loop=!audio.loop;schedule();return player();
    case 'mute': audio.muted=!audio.muted;schedule();return player();
    case 'queue': location.hash='queue';return;
    case 'retry': return start();
  }
  if (!listener) return auth(false,()=>act(action,id).catch(errorMessage));
  switch(action) {
    case 'track': case 'release': return update({action,id,track:id});
    case 'new': pendingTrack=dialog.open?pendingTrack:null;return editList();
    case 'rename': pendingTrack=null;return editList(id);
    case 'delete': return modal('Delete playlist?',btn('confirm','Confirm deletion','',id,'pill','Delete playlist'));
    case 'confirm': await update({action:'delete',id});location.hash='playlists';return;
    case 'add':
      pendingTrack=id;
      return modal('Add to playlist',listener.lists.map(p=>p.tracks.includes(id)?`<p>${esc(p.title)} · Added</p>`:
        btn('insert','Add to '+p.title,'plus',p.id,'pill secondary',esc(p.title))).join('')+
        btn('new','New playlist','plus','','pill','New playlist'));
    case 'insert': await update({action:'add',id,track:pendingTrack});pendingTrack=null;return toast('Added to playlist');
    case 'pick': {
      const options=tracks.filter(t=>!list(playlist).tracks.includes(t.id));
      return modal('Add a track',options.map(t=>btn('append',t.title,'plus',t.id,'pill secondary',esc(t.title))).join('')||'<p>All tracks added.</p>');
    }
    case 'append': return update({action:'add',id:playlist,track:id});
    case 'remove': return update({action,id:playlist,track:id});
    case 'up': case 'down': return update({action:'move',id:playlist,track:id,direction:action==='up'?-1:1});
  }
}
document.onclick=e=>{
  const button=e.target.closest('[data-do]');
  if (button) act(button.dataset.do,button.dataset.id).catch(errorMessage);
};
async function start() {
  main.innerHTML=empty('Loading music…');
  try { await refresh(); }
  catch { main.innerHTML=empty(tr(10,'Music could not load.')+btn('retry',tr(9,'Retry'),'','','pill',tr(9,'Retry'))); }
}
start();
