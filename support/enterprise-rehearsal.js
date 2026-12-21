import { randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';

export function client(base) {
  let cookie='';
  return async(path,input,csrf)=>{
    const response=await fetch(base+path,{headers:{Cookie:cookie,...(input===undefined?{}:
      {'Content-Type':'application/json','X-Enterprise-CSRF':csrf??'','X-Listener-CSRF':csrf??''})},
      ...(input===undefined?{}:{method:'POST',body:JSON.stringify(input)})});
    const set=response.headers.get('set-cookie');
    if(set)cookie=set.split(';',1)[0];
    return {status:response.status,body:await response.json(),cookie};
  };
}
export function workflow(call) {
  const members=['artist','label','producer','icv','editor','reviewer'];
  return async function prepare(){
    const duration=7200000;
    const a=await call('sponsor','party',{kind:'artist',name:'Sora Vale'});
    const l=await call('sponsor','party',{kind:'label',name:'Horizon Collective'});
    const ai=await call('sponsor','invite',{party:a.id,invitee:'artist'});
    const li=await call('sponsor','invite',{party:l.id,invitee:'label'});
    await call('artist','enroll',{invite:ai.id});
    await call('label','enroll',{invite:li.id});
    const mandate=await call('sponsor','mandate',{title:'Local EP rehearsal',members,duration});
    await call('reviewer','approveMandate',{mandate:mandate.id});
    const project=await call('artist','brief',{mandate:mandate.id,label:l.id,title:'Afterglow EP',goal:'Synthetic listening and stage rehearsal'});
    const q=await call('reviewer','qualify',{worker:'icv',capability:'metadata',tool:'metadata-v1',evidence:'Fixture metadata rubric',duration});
    const task=await call('producer','assign',{project:project.id,qualification:q.id});
    assert.equal((await call('icv','tool',{job:task.id,tool:'metadata-v1'})).valid,true);
    await call('reviewer','acceptTask',{job:task.id});
    const take=await call('producer','take',{project:project.id,arrangement:'Verse and chorus',edit:'Synthetic take 1'});
    const revised=await call('producer','take',{project:project.id,parent:take.id,arrangement:'EP arrangement',edit:'Final bounded take'});
    const stage=await call('producer','stage',{project:project.id,cameras:[
      {name:'Wide room',x:0,z:10},{name:'Left close',x:-2,z:7}],cuts:[
      {camera:'Wide room',seconds:6,caption:'Introduce Horizon Room'},
      {camera:'Left close',seconds:8,caption:'Cut to the Afterglow artwork'}]});
    const venue=await call('producer','rehearsal',{stage:stage.id});
    const handoff=await call('producer','deliverable',{take:revised.id,stage:stage.id,job:task.id});
    await call('reviewer','accept',{deliverable:handoff.id,pin:handoff.pin});
    const candidate=await call('editor','admit',{deliverable:handoff.id,pin:handoff.pin});
    const permit=await call('reviewer','approvePreview',{candidate:candidate.id,pin:candidate.pin});
    const agreement=await call('sponsor','agreement',{project:project.id,pool:101,artistBps:6300});
    await call('reviewer','approveAgreement',{agreement:agreement.id});
    const prospect=await call('sponsor','prospect',{label:l.id,title:'Synthetic label relationship'});
    await call('sponsor','advance',{opportunity:prospect.id});
    const quote=await call('sponsor','quote',{cents:0,title:'Synthetic release rehearsal'});
    assert.equal((await call('finance','approveQuote',{quote:quote.id})).cents,0);
    return {mandate,project,q,task,take,revised,stage,venue,handoff,candidate,permit,agreement,prospect};
  };
}
export function operatorClients(base,keys) {
  const connected=new Map();
  async function operator(actor) {
    if(!connected.has(actor)) {
      const request=client(base);
      assert.equal((await request('/enterprise/login',{actor,key:keys[actor]})).status,200);
      connected.set(actor,request);
    }
    return connected.get(actor);
  }
  return {
    operator,
    async call(actor,op,input,options={}) {
      const request=await operator(actor);
      const {body:state}=await request('/enterprise/state');
      const result=await request('/enterprise/action',{op,input,key:randomUUID(),revision:state.revision,...options},state.csrf);
      if(result.status!==200)throw Error(actor+' '+op+': '+result.status+' '+result.body.error);
      return result.body.data;
    },
  };
}
