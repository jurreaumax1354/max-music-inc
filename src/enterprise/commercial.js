import { check, get, distinct, operation as op, text, integer } from './authority.js';
import { quoteReceipt } from '../infra/ports.js';
export const commercial={
  quote:op('sponsor',({t,input,id,actor})=>{
    check(input.cents===0,'FINANCIAL_POLICY');
    const row={id,title:text(input.title),cents:0,by:actor.id,state:'draft'};
    t.quotes.push(row);return row;
  }),
  approveQuote:op('finance',({t,input,actor})=>{
    const q=get(t.quotes,input.quote);distinct(actor,q.by);
    check(q.state==='draft','QUOTE_CLOSED',409);
    q.state='approved';return quoteReceipt(q);
  }),
  agreement:op('sponsor',({t,input,id,actor})=>{
    const p=get(t.projects,input.project);
    const row={id,project:p.id,by:actor.id,pool:integer(input.pool,0,1000000),
      artistBps:integer(input.artistBps,0,10000),state:'draft'};
    t.agreements.push(row);return row;
  }),
  approveAgreement:op('reviewer',({t,input,actor})=>{
    const row=get(t.agreements,input.agreement);distinct(actor,row.by);
    check(row.state==='draft','AGREEMENT_CLOSED',409);
    row.state='approved';return row;
  }),
};
