import { check, text } from '../enterprise/authority.js';
import { hash } from '../recovery/ledger.js';

const missing = {
  I: 'Issuer, Governor mapping and revocation traces',
  V: 'Isolated runtime specification and quota receipts',
  M: 'MII registry schema, reconciler and rollback traces',
  D: 'Dedicated store handles and rotation evidence',
  W: 'Compute lease, cancellation and egress contracts',
  X: 'Extension registration and scoped decision receipts',
  R: 'Independent custody and owner-unavailable restore'
};

// Consumer side only. No network, infrastructure allocation or implicit fallback.
export function adapter(port, manifest) {
  check(Object.hasOwn(missing, port), 'UNKNOWN_PORT');
  return {
    describe: () => ({port, institution:manifest.institution, digest:manifest.digest,
      state:'blocked', evidenceRequired:missing[port]}),
    invoke: () => check(false, 'EXTERNAL_ACTIVATION_DISABLED')
  };
}

export function plan(input) {
  const {institution, model, owner, operator, delegation} = input;
  check(Object.keys(input).every(k=>['institution','model','owner','operator','delegation'].includes(k)),
    'UNKNOWN_FIELD');
  for(const value of [institution,owner,operator])
    check(typeof value==='string' && /^[a-z][a-z0-9-]{1,39}$/.test(value),'INVALID_ID');
  check((model==='max-owned' && owner==='max' && operator==='max') ||
    (model==='client-owned' && owner!=='max' && operator===owner) ||
    (model==='max-managed' && owner!=='max' && operator==='max'), 'OWNERSHIP_CONFLICT');
  const definition={template:'music.institution/v1-local',institution,model,owner,operator,
    delegation:model==='max-managed'?text(delegation):null,
    spendUSD:0,card:false,autoUpgrade:false,activate:false,deploy:false,public:false};
  const manifest={...definition,digest:hash(definition)};
  return {...manifest,ports:Object.keys(missing).map(port=>adapter(port,manifest).describe())};
}
