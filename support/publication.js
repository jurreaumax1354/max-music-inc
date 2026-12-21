// Single-lineage local lab. Never open the live catalog as a publication journal.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { openStorage, parseSnapshot, witnessPath } from '../src/admin/storage.js';
import { authenticate, withVerifiedObject } from '../src/recovery/custody.js';
import { enroll, hash, requireState } from '../src/recovery/ledger.js';
import { operator } from '../src/recovery/checkpoint.js';
import { lab, checkAdvance } from './simulated-custody.js';

const mode = 'SIMULATED';
const event = (actor, type, detail = {}) => ({ mode, actor, type, at: new Date().toISOString(), ...detail });

export function initialize(directory, actor) {
  operator(actor);
  requireState(!existsSync(directory) && !existsSync(witnessPath(directory)), 'ALREADY_INITIALIZED');
  openStorage(directory)(data => {
    requireState(!data.ledger && !data.audit.length, 'ALREADY_INITIALIZED');
    enroll(data);
    data.publications = [];
    data.audit.push(event(actor, 'PUBLICATION_INITIALIZED'));
  });
}

function snapshot(item) {
  return parseSnapshot(JSON.parse(item.object).snapshot);
}

export function openPublication(directory, actor, { interrupt = () => {}, faults = {}, minimum } = {}) {
  operator(actor);
  requireState(existsSync(join(directory, 'catalog.json')) && existsSync(witnessPath(directory)),
    'MISSING_PUBLICATION_STORE');
  const transact = openStorage(directory);
  // A separately retained journal tip can detect rollback of both local copies.
  const read = () => transact(data => {
    requireState(data.ledger && data.audit[0]?.type === 'PUBLICATION_INITIALIZED' &&
      Array.isArray(data.publications), 'INVALID_PUBLICATION_STORE');
    if (minimum !== undefined) {
      requireState(minimum?.lineage === data.ledger.lineage && Number.isSafeInteger(minimum.sequence) &&
        minimum.sequence > 0 && minimum.sequence <= data.audit.length &&
        hash(data.audit[minimum.sequence - 1]) === minimum.tip, 'PUBLICATION_ROLLBACK');
    }
    return data;
  });
  read();

  // Never hold the writer lock over an adapter call. An intervening commit invalidates the result.
  async function attempt(operation, fn) {
    const initial = read();
    let sequence = initial.audit.length;
    const item = initial.publications.at(-1);
    function commit(type, detail = {}, apply = () => {}) {
      transact(data => {
        requireState(data.audit.length === sequence, 'PUBLICATION_MOVED');
        apply(data.publications.at(-1), data.publications);
        data.audit.push(event(actor, type, { operation, position: data.publications.at(-1)?.identity.position, ...detail }));
      });
      sequence++;
      interrupt(type);
    }
    try {
      return await fn(item, commit);
    } catch (error) {
      const reason = /^[A-Z_]+$/.test(error.message) ? error.message : 'OPERATION_FAILED';
      transact(data => data.audit.push(event(actor, 'REJECTED', {
        operation, reason, position: item?.identity.position, status: item?.status,
      })));
      throw error;
    }
  }

  function adapter(item, commit) {
    const stored = item.stored && { receipt: item.stored, bytes: Buffer.from(item.object) };
    const env = lab({
      stored,
      onStored: receipt => commit('OBJECT_STORED', { receiptHash: hash(receipt) }, p => { p.stored = receipt; }),
      onStaged: () => interrupt('DURING_STAGE'),
    });
    Object.assign(env.faults, faults);
    return env;
  }

  return {
    inspect() {
      const { publications, audit, ledger } = read();
      const latest = publications.at(-1);
      return { mode, watermark: { lineage: ledger.lineage, sequence: ledger.sequence, tip: ledger.tip },
        status: latest?.status ?? 'EMPTY', identity: latest?.identity,
        receipt: latest?.receipt, previous: latest?.previous, proof: latest?.proof, audit };
    },
    announce(input) {
      return attempt('announce', async (prior, commit) => {
        const identity = structuredClone(input.identity);
        const bytes = Buffer.from(input.bytes);
        await withVerifiedObject(bytes, identity, () => {});
        if (prior && hash(prior.identity) === hash(identity)) {
          commit('DUPLICATE_ANNOUNCEMENT');
          return;
        }
        requireState(!prior || prior.status === 'ACCEPTED', 'ANNOUNCEMENT_CONFLICT');
        checkAdvance(prior?.identity, identity);
        const item = { identity, object: bytes.toString(), status: 'ANNOUNCED',
          announcedAt: new Date().toISOString(), previous: prior?.identity ?? null };
        if (prior) {
          const prefix = snapshot(prior).audit;
          requireState(hash(snapshot(item).audit.slice(0, prefix.length)) === hash(prefix), 'HISTORY_FORK');
        }
        commit('ANNOUNCED', { identity, previous: item.previous }, (_, items) => items.push(item));
      });
    },
    resume() {
      return attempt('resume', async (item, commit) => {
        requireState(item && item.status !== 'ACCEPTED', 'NOT_PENDING');
        if (item.status === 'ANNOUNCED') {
          commit('PENDING_CUSTODY', {}, p => { p.status = 'PENDING_CUSTODY'; });
        }
        commit('ATTEMPT_STARTED', { from: item.status });
        const env = adapter(item, commit);
        const receipt = await env.client.deposit({ identity: item.identity, bytes: Buffer.from(item.object) });
        const receiptHash = hash(receipt);
        // Reconfirm the stored object even on retry after a successful trust check.
        env.publish(receipt, item.identity);
        if (!item.receipt) {
          commit('CUSTODY_ACKNOWLEDGED', { receiptHash }, p => {
            p.status = 'CUSTODY_ACKNOWLEDGED';
            p.receipt = receipt;
          });
        } else {
          requireState(hash(item.receipt) === receiptHash, 'RECEIPT_CONFLICT');
        }
        // The candidate signer is private to this attempt, never exposed for recovery.
        commit('VERIFYING_TRUST');
        const proof = await authenticate(env.anchor, env.policy, receipt);
        commit('TRUST_VERIFIED', { proof }, p => {
          p.status = 'TRUST_VERIFIED';
          p.proof = proof;
        });
        commit('ACCEPTED', { receiptHash }, p => {
          requireState(p.status === 'TRUST_VERIFIED' && p.proof.expires > Date.now(), 'STALE_PROOF');
          p.status = 'ACCEPTED';
        });
      });
    },
    recover(receipt, destination) {
      return attempt('recover', async (item, commit) => {
        requireState(item?.status === 'ACCEPTED', 'PUBLICATION_PENDING');
        requireState(receipt && hash(receipt) === hash(item.receipt), 'STALE_RECEIPT');
        commit('STAGING_STARTED');
        const env = adapter(item, commit);
        env.publish(receipt, item.identity);
        const result = await env.client.recover(receipt, item.identity, destination, actor);
        commit('STAGE_VERIFIED', { runId: result.runId, reportPin: result.reportPin });
        return result;
      });
    },
  };
}
