import { randomUUID } from 'node:crypto';
import { validateMetadata } from './validation.js';

export const states = Object.freeze({
  draft: 'draft', submitted: 'submitted', validated: 'validated',
  rejected: 'rejected', restricted: 'restricted',
});

export function createIngestionStore(data = {}, actor = "local-fixture") {
  const submissions = new Map(data.submissions);
  const keys = new Map(data.keys);
  const releases = new Map(data.releases);

  function submit(input) {
    // The synchronous commit makes duplicate detection and catalog association atomic in this process.
    const suppliedKey = input?.submissionKey;
    const key = typeof suppliedKey === 'string' ? suppliedKey.trim() : undefined;
    if (keys.has(key)) return { kind: 'duplicate', id: keys.get(key) };
    if (submissions.size >= 100) return { kind: 'capacity' };
    const record = {
      id: randomUUID(), state: states.draft, validation: null,
      needsReview: false, releaseId: null, history: [],
    };
    const event = (type, detail = {}) => record.history.push({
      actor, sequence: record.history.length + 1, at: new Date().toISOString(), type, ...detail,
    });
    const transition = (state) => {
      const previous = record.state;
      record.state = state;
      event('state_changed', { previous, state });
    };

    event('submission_received');
    transition(states.submitted);
    event('validation_started');
    const { submissionKey, metadata, errors } = validateMetadata(input);
    record.validation = { passed: errors.length === 0, errors };
    event('validation_completed', { passed: record.validation.passed, errorCount: errors.length });
    if (errors.length) {
      event('validation_failed', { errorCount: errors.length });
      transition(states.rejected);
    } else {
      transition(states.validated);
      const id = randomUUID();
      const { tracks, release, ...context } = metadata;
      const recordings = tracks.map(({ position, ...recording }) => ({ id: randomUUID(), ...recording }));
      releases.set(id, {
        ...release, ...context, id, state: states.restricted,
        rightsStatus: 'unverified', distributionReady: false,
        recordings,
        tracks: tracks.map(({ position }, i) => ({ position, recordingId: recordings[i].id })),
      });
      record.releaseId = id;
      event('catalog_created', { releaseId: id, state: states.restricted });
      transition(states.restricted);
    }
    record.needsReview = true;
    event('human_review_required', { reason: errors.length ? 'metadata_correction' : 'rights_unverified' });
    submissions.set(record.id, record);
    if (submissionKey) keys.set(submissionKey, record.id);
    return { kind: errors.length ? 'rejected' : 'accepted', id: record.id };
  }

  return {
    submit,
    snapshot: () => ({ submissions: [...submissions], keys: [...keys], releases: [...releases] }),
    submission: (id) => structuredClone(submissions.get(id)),
    release: (id) => structuredClone(releases.get(id)),
    submissions: () => structuredClone([...submissions.values()].reverse()),
    releases: () => structuredClone([...releases.values()].reverse()),
  };
}
