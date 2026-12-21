import { operation as op, text, get, check } from './authority.js';
export const operations={
  prospect:op('sponsor',({t,input,id})=>{
    const label=get(t.parties,input.label);
    check(label.kind==='label','INVALID_LABEL',422);
    const row={id,label:label.id,title:text(input.title),state:'prospect'};
    t.opportunities.push(row);return row;
  }),
  advance:op('sponsor',({t,input})=>{
    const row=get(t.opportunities,input.opportunity);
    check(row.state!=='archived','OPPORTUNITY_CLOSED',409);
    row.state=row.state==='prospect'?'partner':'archived';
    return row;
  }),
};
