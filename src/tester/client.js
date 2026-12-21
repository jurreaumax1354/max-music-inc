const at=id=>document.getElementById(id);
let csrf, busy=false;
const status=text=>{at('status').textContent=text;};
async function api(data){
  const response=await fetch('/tester/api',data?{
    method:'POST',headers:{'Content-Type':'application/json',...(csrf?{'x-tester-csrf':csrf}:{})},body:JSON.stringify(data),
  }:undefined);
  if(!response.ok)throw Error(String(response.status));
  return response.json();
}
function render(state){
  csrf=state?.csrf;
  at('login').hidden=Boolean(state);at('workspace').hidden=!state;
  at('role').textContent=state?.label??'';
  at('guide').textContent=state?.guide??'';
  at('feature').replaceChildren(...(state?.features??[]).map(name=>new Option(name,name)));
  at('submissions').replaceChildren(...(state?.submissions??[]).map(item=>{
    const li=document.createElement('li');
    li.textContent=[item.feature,item.classification,item.status,item.submittedAt,'Expected: '+item.expected,'Actual: '+item.actual,'Steps: '+item.steps,item.evidence].filter(Boolean).join(' · ');
    return li;
  }));
}
async function refresh(){
  try{render(await api());}
  catch(error){render();if(error.message!=='401')status('Tester workspace unavailable.');}
}
async function action(fn){
  if(busy)return;
  busy=true;
  try{await fn();}
  catch(error){
    if(error.message==='401')render();
    status('Request could not be completed. Check your session and form.');
  }finally{busy=false;}
}
at('login').addEventListener('submit',event=>{
  event.preventDefault();
  const password=at('password').value;
  at('password').value='';
  action(async()=>{await api({operation:'sign-in',name:at('name').value,password});await refresh();status('Signed in.');});
});
at('feedback').addEventListener('submit',event=>{
  event.preventDefault();
  action(async()=>{
    await api({operation:'submit',...Object.fromEntries(new FormData(event.target))});
    event.target.reset();await refresh();status('Feedback submitted.');
  });
});
at('logout').addEventListener('click',()=>action(async()=>{
  await api({operation:'sign-out'});at('feedback').reset();render();status('Signed out.');
}));
addEventListener('pagehide',()=>{at('feedback').reset();render();});
addEventListener('pageshow',refresh);
