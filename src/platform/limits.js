// Per-process work budget for expensive local password checks. Each realm
// owns its counter; the loopback server does not trust forwarded identities.
export function authBudget(clock=Date.now){
  let reset=0,count=0;
  return res=>{
    const now=clock();
    if(now>=reset){reset=now+60000;count=0;}
    if(count>=32){
      res.setHeader('Retry-After',String(Math.ceil((reset-now)/1000)));
      return false;
    }
    count++;
    return true;
  };
}
