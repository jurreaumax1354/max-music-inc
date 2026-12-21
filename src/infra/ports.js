import { check } from '../enterprise/authority.js';
export function external() { check(false,'EXTERNAL_ACTIVATION_DISABLED'); }
export function quoteReceipt(quote) {
  return {quote:quote.id,cents:0,mode:'sandbox',settlement:'disabled'};
}
