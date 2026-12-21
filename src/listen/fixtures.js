import { createIngestionStore } from '../catalog/ingestion.js';
import { approved, changeRelease } from '../catalog/rights.js';
import { register } from '../media/assets.js';
import { canApprove } from '../media/versions.js';

// Curated metadata is only for this local fixture namespace. No staff ingestion is published.
export const editions = [
  ['Afterglow', 'Sora Vale', 'Electronic', 9, ['Afterglow', 'Low Orbit', 'First Light']],
  ['Violet Hour', 'Mira Sol', 'Ambient', 1],
  ['Phase Shift', 'Kinetic Form', 'Electronic', 2],
  ['Higher Ground', 'Atlas North', 'Cinematic', 3],
  ['Soft Focus', 'Luna Park', 'Chill', 4],
  ['Sun Drift', 'Rio Calder', 'Chill', 5],
  ['Undercurrent', 'Echo Fields', 'Ambient', 6],
  ['Signal Lost', 'Orbit Club', 'Electronic', 7],
  ['Blue Static', 'Nova Relay', 'Cinematic', 8],
];

// Arrange the WP006 synthetic 8kHz sine fixture into short local test loops.
function loop(index, seconds) {
  const bytes = Buffer.alloc(44 + seconds * 16000);
  bytes.write('RIFF');
  bytes.writeUInt32LE(bytes.length - 8, 4);
  bytes.write('WAVEfmt ', 8);
  bytes.writeUInt32LE(16, 16);
  bytes.writeUInt16LE(1, 20);
  bytes.writeUInt16LE(1, 22);
  bytes.writeUInt32LE(8000, 24);
  bytes.writeUInt32LE(16000, 28);
  bytes.writeUInt16LE(2, 32);
  bytes.writeUInt16LE(16, 34);
  bytes.write('data', 36);
  bytes.writeUInt32LE(bytes.length - 44, 40);
  const melody = [0, 7, 12, 14, 3, 10, 7, 12, -2, 5, 10, 14, 3, 7, 15, 12];
  const beat = 0.34 + index * 0.017;
  for (let i = 0; i < seconds * 8000; i++) {
    const t = i / 8000;
    const step = Math.floor(t / beat);
    const phase = t % beat;
    const semitones = melody[(step + index) % melody.length] + index - 12;
    const tone = speed => Math.sin(i * Math.PI / 10 * speed);
    const note = tone(2 ** (semitones / 12)) * Math.exp(-phase * 6) * Math.min(1, phase * 100);
    const bass = tone(2 ** ((index - 30) / 12)) * Math.sin(Math.PI * phase / beat);
    bytes.writeInt16LE(Math.round((6500 * note + 3300 * bass) * Math.min(1, seconds - t)), 44 + i * 2);
  }
  return bytes;
}

export const fixtureKey = i => 'wp011-listener-' + i;

export function seed(data) {
  if (data.submissions.length || data.releases.length || data.audit.length) throw Error('Expected empty demo store');
  const actor = 'synthetic-editor';
  const today = new Date().toISOString().slice(0, 10);
  const audit = (type, fields) => data.audit.push({ actor, at: new Date().toISOString(), type, ...fields });
  let index = 0;
  editions.forEach(([title, name, , , titles = [title]], i) => {
    const store = createIngestionStore(data, actor);
    const submission = store.submit({
      submissionKey: fixtureKey(i), provenance: { source: 'synthetic', reference: fixtureKey(i) },
      parties: [{ id: 'artist', name }], rightsHolders: [{ id: 'fixture', name: 'Test fixture' }],
      release: { title, type: titles.length === 1 ? 'single' : 'ep', artistIds: ['artist'], rightsHolderIds: ['fixture'] },
      tracks: titles.map((title, j) => ({
        position: j + 1, title, artistIds: ['artist'], durationMs: (28 - index - j) * 1000,
      })),
    });
    if (submission.kind !== 'accepted') throw Error('Invalid listener fixture');
    Object.assign(data, store.snapshot());
    audit('accepted', { submissionId: submission.id });
    const release = data.releases.at(-1)[1];
    release.createdBy = actor;
    if (i === 8) return; // No recording bytes yet.
    for (const recording of release.recordings) {
      const fields = new Map(Object.entries({
        release: release.id, recording: recording.id, synthetic: 'yes',
        audio: { name: 'tone.wav', bytes: loop(index++, recording.durationMs / 1000) },
      }));
      if (!register(data, fields, actor, today, audit).location) throw Error('Invalid fixture audio');
    }
    if (i === 7) return; // Unreviewed, visibly restricted.
    for (const action of ['review', 'decide']) {
      const reviewer = action === 'decide' ? 'synthetic-reviewer' : actor;
      const form = new URLSearchParams({
        revision: release.revision, composition: 'syn-1', master: 'syn-2', document: 'syn-3',
        territory: 'US', usage: 'preview', from: today, until: '2099-01-01',
        decision: approved, rationale: 'Synthetic local preview only',
      });
      if (action === 'decide' && !canApprove(data, release)) throw Error('Invalid fixture binding');
      const error = changeRelease(release, action, form, reviewer, today);
      if (error) throw Error(error);
      audit(action, { actor: reviewer, releaseId: release.id, state: release.rightsStatus,
        evidence: release.evidence, decision: release.decision, revision: release.revision });
    }
  });
}
