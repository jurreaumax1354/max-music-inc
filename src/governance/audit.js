export function record(data,actor,type,at,detail={}) {
  data.audit.push({actor,type,at:new Date(at).toISOString(),...detail});
}
export function auditFor(data,tenant) {
  return data.audit.filter(e=>e.tenant===tenant).map(({actor,type,at,sequence,receipt,reason,accounting})=>
    ({actor,type,at,sequence,receipt,reason,accounting}));
}
