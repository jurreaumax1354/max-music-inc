import { hash } from '../recovery/ledger.js';
export function qualifiedReceipt(delivery) {
  const {method,bytes,consent,listener,version,release,day}=delivery;
  // One synthetic qualifying use per account/version/day. Range probes,
  // seeks below 8 KiB and HEAD responses are transport diagnostics only.
  if(method!=='GET'||bytes<8192||!consent)return null;
  return {id:hash([listener,version,day]),version,release,day,policy:'fixture-v1'};
}
