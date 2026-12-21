import { integer, check, operation as op } from '../enterprise/authority.js';
import { limits } from './capabilities.js';
export const infrastructure={
  reserve:op('sponsor',({t,input})=>{
    check(input.cents===0 && input.card===false && input.upgrade===false &&
      input.activation===false,'FINANCIAL_POLICY');
    const bytes=integer(input.bytes,0,limits.bytes);
    check(t.bytes+bytes<=limits.bytes,'QUOTA_EXHAUSTED',409);
    t.bytes+=bytes;return {reserved:t.bytes,cents:0};
  }),
};
