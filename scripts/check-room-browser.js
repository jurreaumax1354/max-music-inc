// Run against a freshly registered synthetic Preview, never an operational service.
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';

const port=process.env.PORT || '3014';
assert.match(port,/^\d+$/);
const run=(...args)=>execFileSync('coderabbit-agent-browser',args,{encoding:'utf8',timeout:15000}).trim();
const js=source=>run('eval',source);
function check(label,expression) {
  assert.equal(js('Boolean('+expression+')'),'true',label);
  console.log('PASS',label);
}
function waitFor(selector) {
  run('wait',selector);
}
try {
  run('open','http://127.0.0.1:'+port+'/listen');
  run('reload');
  waitFor('.room-entry');
  check('guest fixture','document.querySelector("#account [data-do=login]")');
  for(const [w,h] of [[1440,900],[390,844]]) {
    run('set','viewport',String(w),String(h));
    run('set','media','dark','reduced-motion');
    run('focus','.room-entry');
    run('press','Enter');
    waitFor('.room-panel:not([hidden]) canvas');
    run('wait','450');
    check('focus and labels '+w,`document.activeElement.matches('.room h1') &&
      document.querySelector('canvas[aria-describedby=room-help]') &&
      document.querySelectorAll('.room-controls [aria-label]').length===5`);
    check('viewport '+w,`innerWidth===${w} && document.documentElement.scrollWidth<=innerWidth &&
      document.querySelector('canvas').width>300`);
    js(`window.panel=document.querySelector('canvas'); window.offset=document.querySelector('.room-surface').style.left;
      window.drawCount=0;window.observer=new MutationObserver(()=>window.drawCount++);
      observer.observe(document.querySelector('.room-surface'),{attributes:true});true`);
    run('focus','canvas');
    run('press','ArrowRight');
    run('wait','350');
    check('reduced motion and arrow navigation '+w,`matchMedia('(prefers-reduced-motion: reduce)').matches &&
      drawCount===1 && document.querySelector('.room-surface').style.left!==offset &&
      document.querySelector('output').textContent.includes('Right 1')`);
    run('click','[data-step=ArrowUp]');
    check('move closer '+w,`document.querySelector('output').textContent.includes('9 m')`);
    run('click','.room-toggle');
    check('2D view '+w,`document.querySelector('.room-panel').hidden &&
      document.querySelector('.room-list a').href===document.querySelector('.room-surface').href &&
      document.querySelector('.room-list a').offsetWidth>0`);
    run('click','.room-toggle');
    run('wait','250');
    check('no autoplay '+w,`document.querySelector('audio').paused &&
      !performance.getEntriesByType('resource').some(e=>e.name.includes('/listen/audio'))`);
    js("window.target=document.querySelector('.room-surface').href;observer.disconnect();true");
    run('click','.room-surface');
    waitFor('.detail');
    check('selected release and teardown '+w,`location.href===target &&
      document.querySelector('.detail h1').textContent==='Afterglow' &&
      !panel.isConnected && panel.width===0 && document.activeElement.matches('.room-entry')`);
    run('click','.room-entry');
    waitFor('.room-surface');
    run('click','.room-exit');
    waitFor('.detail');
    check('return to launch release '+w,'location.href===target');
    run('click','.brand');
    waitFor('.hero');
  }
  js(`window.originalFetch=window.fetch;window.fetch=(url,options)=>url==='/listen/art/9'
    ? Promise.resolve(new Response('',{status:404})):originalFetch(url,options);true`);
  run('click','.room-entry');
  waitFor('.room-list:not([hidden]) a');
  check('missing artwork switches to text-only release',`document.querySelector('.room-panel').hidden &&
    document.querySelector('.room-status').textContent.includes('unavailable')`);
  run('click','.room-list a');
  waitFor('.detail');
  check('2D selection', 'location.href===target');
} finally {
  run('set','media','light');
  run('set','viewport','1440','900');
  run('reload');
}
