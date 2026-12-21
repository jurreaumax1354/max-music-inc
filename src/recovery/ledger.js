import { randomUUID } from 'node:crypto';
import { checksum } from '../media/wave.js';

export const hash = value => checksum(JSON.stringify(value));

export function requireState(ok, code) {
  if (!ok) throw new Error(code);
}

// Legacy events retain their original content and order, pinned as one prefix.
export function enroll(data) {
  data.ledger = {
    lineage: randomUUID(), legacy: data.audit.length,
    sequence: data.audit.length, tip: hash(data.audit),
  };
}

// Bind each committed projection to its final event without hashing the chain recursively.
export function projection({ ledger, audit, ...state }) {
  return hash(state);
}

export function seal(data, start) {
  data.audit.at(-1).projection = projection(data);
  const ledger = data.ledger;
  for (const event of data.audit.slice(start)) {
    event.sequence = ++ledger.sequence;
    event.previous = ledger.tip;
    ledger.tip = hash(event);
  }
}

export function gap(first, last) {
  throw Object.assign(new Error('MISSING_EVENT_RANGE'), { range: { first, last } });
}

export function verifyLedger(data) {
  const ledger = data.ledger;
  requireState(ledger?.lineage && Number.isSafeInteger(ledger.legacy) &&
    ledger.legacy >= 0 && ledger.legacy <= data.audit.length, 'INCOMPLETE_PROVENANCE');
  let tip = hash(data.audit.slice(0, ledger.legacy));
  const seen = new Set();
  for (let i = ledger.legacy; i < data.audit.length; i++) {
    const event = data.audit[i];
    requireState(!seen.has(event.sequence), 'DUPLICATE_EVENT');
    seen.add(event.sequence);
    if (event.sequence !== i + 1) {
      const reordered = data.audit.slice(i + 1).some(e => e.sequence === i + 1);
      if (reordered) throw new Error('REORDERED_EVENT');
      requireState(Number.isSafeInteger(event.sequence) && event.sequence > i + 1, 'EVENT_INTEGRITY');
      gap(i + 1, event.sequence - 1);
    }
    requireState(event.previous === tip && event.actor && event.type && event.at, 'EVENT_INTEGRITY');
    tip = hash(event);
  }
  if (ledger.sequence > data.audit.length) gap(data.audit.length + 1, ledger.sequence);
  requireState(ledger.sequence === data.audit.length, 'EVENT_INTEGRITY');
  requireState(ledger.tip === tip, 'EVENT_INTEGRITY');
}
