const byId = id => document.getElementById(id);
const path = location.pathname;
const section = {'/listen':'listen','/studio':'studio','/workflow':'workflow','/production':'production','/interactive':'interactive','/industry':'industry','/about':'about','/feedback':'feedback'}[path] ?? 'overview';
byId('overview').hidden = section !== 'overview';
byId(section).hidden = false;
document.querySelector(`nav a[href="${path}"]`)?.setAttribute('aria-current','page');

const steps = [
  ['Artist and label onboarding','Separate synthetic artist and label workspaces establish project membership. No real sign-up or account data is accepted here.'],
  ['Governed ICV assignment','The local workflow tests role qualification, assignment scope, oversight and escalation. This demonstration grants no workforce permissions.'],
  ['Studio and deliverables','A creative brief leads to a reviewed, versioned deliverable with credits and provenance. Production controls stay in the local workspace.'],
  ['Rights review and playback','The local application binds preview approval to exact media versions. Try a synthetic grant and withdrawal in Listen.'],
  ['Usage reconciliation','The local rehearsal reconciles synthetic usage against the approved version. This walkthrough records no usage or payments.'],
  ['Withdrawal and restricted recovery','The rehearsal removes withdrawn playback rights and stages a restricted recovery copy. This demo cannot restore a store or grant access.'],
];
if (section === 'workflow') {
  let step = 0;
  function renderStep(focus=false) {
    byId('step-title').textContent = (step+1)+' / '+steps.length+' · '+steps[step][0];
    byId('step-body').textContent = steps[step][1];
    byId('back').disabled = step === 0;
    byId('next').disabled = step === steps.length-1;
    if(focus) byId('step-title').focus();
  }
  byId('back').onclick = () => {step--; renderStep(true);};
  byId('next').onclick = () => {step++; renderStep(true);};
  renderStep();
}

if(section === 'listen') {
  const sleeve = byId('sleeve'), img = sleeve.querySelector('img'), canvas = sleeve.querySelector('canvas');
  let current, generation=0, drawing=0, dispose, audio, voice, gain;
  const withdrawn = new Set();
  const message = text => { byId('play-status').textContent=text; };
  function stop(){
    generation++;
    if(voice){voice.onended=null; voice.stop(); voice.disconnect(); gain.disconnect(); voice=null; gain=null;}
  }
  function flat(text='2D artwork'){
    drawing++;
    const clean=dispose;
    dispose=null;
    clean?.();
    canvas.hidden=true;
    byId('turn').hidden=true;
    img.hidden=false;
    byId('visual').textContent=text;
  }
  function choose(release){
    stop(); flat(); current=release;
    byId('album').hidden=false;
    byId('release-title').textContent=release.title+' · '+release.artist;
    img.src=release.cover; img.alt='Abstract cover for '+release.title;
    byId('play').disabled=byId('revoke').disabled=withdrawn.has(release);
    message(withdrawn.has(release)?'Demo rights withdrawn; playback unavailable.':'Demo preview available.');
  }
  img.addEventListener('error',()=>flat('Artwork unavailable; the release remains readable.'));
  byId('flat').onclick=()=>flat();
  byId('view').onclick=async()=>{
    flat();
    const selected=current, attempt=drawing;
    try {
      const [{mount}]=await Promise.all([import('./sleeve.js'),img.decode()]);
      if(selected!==current || attempt!==drawing) return;
      canvas.hidden=false; img.hidden=true; byId('turn').hidden=false;
      byId('visual').textContent='Software 3D · use arrow keys or drag to rotate.';
      dispose=mount(sleeve,true,flat);
      if(!canvas.hidden) canvas.focus();
    } catch {
      if(attempt===drawing) flat('3D unavailable; showing 2D artwork if available.');
    }
  };
  byId('play').onclick=async()=>{
    if(!current || withdrawn.has(current)) return;
    stop();
    const request= generation;
    try {
      audio ??= new AudioContext();
      await audio.resume();
      if(request!==generation || withdrawn.has(current)) return;
      const tone=audio.createOscillator(), envelope=audio.createGain();
      const now=audio.currentTime;
      tone.frequency.value=220;
      envelope.gain.setValueAtTime(0,now);
      envelope.gain.linearRampToValueAtTime(.05, now+.06);
      envelope.gain.setValueAtTime(.05, now+2.8);
      envelope.gain.linearRampToValueAtTime(0, now+3);
      tone.connect(envelope).connect(audio.destination);
      voice=tone; gain=envelope;
      tone.onended=()=>{tone.disconnect(); envelope.disconnect(); if(voice===tone){voice=null; gain=null; message('Demonstration tone ended.');}};
      tone.start(); tone.stop(now+3);
      message('Playing a synthetic demonstration tone.');
    } catch {
      if(request===generation) message('Demonstration audio unavailable.');
    }
  };
  byId('revoke').onclick=()=>{
    if(!current) return;
    withdrawn.add(current); stop(); flat();
    byId('play').disabled=byId('revoke').disabled=true;
    message('Demo rights withdrawn. Playback stopped.');
  };
  addEventListener('pagehide',()=>{stop(); flat();});
  fetch('/assets/catalog.json').then(response=>{
    if(!response.ok) throw Error('Catalogue unavailable');
    return response.json();
  }).then(items=>{
    function render(){
      const term=byId('search').value.trim().toLowerCase();
      const found=items.filter(x=>[x.title,x.artist,x.genre].some(y=>y.toLowerCase().includes(term)));
      byId('catalog-status').textContent=found.length ? found.length+' synthetic releases' : 'No matching releases.';
      byId('releases').replaceChildren(...found.map(release=>{
        const item=document.createElement('li'), button=document.createElement('button');
        button.textContent=release.title+' · '+release.artist;
        button.onclick=()=>choose(release);
        item.append(button); return item;
      }));
    }
    byId('search').addEventListener('input',render);
    render();
  }).catch(()=>{byId('catalog-status').textContent='Catalogue unavailable. Reload to try again.';});
}
