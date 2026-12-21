const types = ['album', 'ep', 'single', 'other'];
const roles = ['artist', 'performer', 'producer', 'composer', 'lyricist', 'engineer', 'other'];
const key = /^[a-z0-9][a-z0-9_-]{0,63}$/;
const upc = /^[0-9]{12}$/;
const isrc = /^[A-Z]{2}[A-Z0-9]{3}\d{7}$/;
const object = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

export function validateMetadata(input) {
  const errors = [];
  const error = (path, code) => errors.push({ path, code });
  function shape(value, path, fields) {
    if (!object(value)) {
      error(path, value === undefined ? 'required' : 'object_expected');
      return {};
    }
    if (Object.keys(value).some((field) => !fields.includes(field))) error(path, 'unknown_field');
    return value;
  }
  function text(value, path, { optional = false, pattern } = {}) {
    if (value === undefined || (typeof value === 'string' && !value.trim())) {
      if (!optional) error(path, 'required');
      else if (value !== undefined) error(path, 'invalid_text');
      return undefined;
    }
    const clean = typeof value === 'string' ? value.trim() : '';
    if (!clean || clean.length > 160 || /[\u0000-\u001f\u007f]/u.test(clean) || (pattern && !pattern.test(clean))) {
      error(path, 'invalid_text');
      return undefined;
    }
    return clean;
  }
  function list(value, path, min = 0, max = 50) {
    if (value === undefined && min === 0) return [];
    if (!Array.isArray(value) || value.length < min || value.length > max) {
      error(path, value === undefined || (Array.isArray(value) && !value.length) ? 'required' : 'invalid_list');
      return [];
    }
    return value;
  }
  function entities(value, path, min) {
    const ids = new Set();
    return list(value, path, min).map((item, i) => {
      const at = `${path}[${i}]`;
      const { id, name } = shape(item, at, ['id', 'name']);
      const localId = text(id, at + '.id', { pattern: key });
      if (localId && ids.has(localId)) error(at + '.id', 'duplicate_reference');
      if (localId) ids.add(localId);
      return { id: localId, name: text(name, at + '.name') };
    });
  }
  const submission = shape(input, '$', ['submissionKey', 'provenance', 'parties', 'labels', 'rightsHolders', 'release', 'tracks']);
  const submissionKey = text(submission.submissionKey, 'submissionKey', { pattern: key });
  const provenance = shape(submission.provenance, 'provenance', ['source', 'reference']);
  if (provenance.source !== 'synthetic') error('provenance.source', provenance.source === undefined ? 'required' : 'synthetic_only');
  const reference = text(provenance.reference, 'provenance.reference');
  const parties = entities(submission.parties, 'parties', 1);
  const labels = entities(submission.labels, 'labels', 0);
  const rightsHolders = entities(submission.rightsHolders, 'rightsHolders', 0);
  function ref(value, path, pool, optional = false) {
    const id = text(value, path, { optional, pattern: key });
    if (id && !pool.some((entry) => entry.id === id)) error(path, 'unknown_reference');
    return id;
  }
  function refs(value, path, pool, min = 0) {
    const values = list(value, path, min).map((id, i) => ref(id, `${path}[${i}]`, pool));
    if (new Set(values).size !== values.length) error(path, 'duplicate_reference');
    return values;
  }
  const release = shape(submission.release, 'release', ['title', 'type', 'artistIds', 'labelId', 'rightsHolderIds', 'upc']);
  const title = text(release.title, 'release.title');
  if (!types.includes(release.type)) error('release.type', release.type === undefined ? 'required' : 'invalid_type');
  const artistIds = refs(release.artistIds, 'release.artistIds', parties, 1);
  const labelId = ref(release.labelId, 'release.labelId', labels, true);
  const rightsHolderIds = refs(release.rightsHolderIds, 'release.rightsHolderIds', rightsHolders);
  const barcode = text(release.upc, 'release.upc', { optional: true, pattern: upc });
  const positions = new Set();
  const tracks = list(submission.tracks, 'tracks', 1).map((entry, i, source) => {
    const at = `tracks[${i}]`;
    const track = shape(entry, at, ['title', 'position', 'artistIds', 'contributors', 'durationMs', 'explicit', 'language', 'isrc']);
    const { position, durationMs, explicit } = track;
    if (!Number.isInteger(position) || position < 1 || position > source.length) error(at + '.position', position === undefined ? 'required' : 'invalid_sequence');
    else if (positions.has(position)) error(at + '.position', 'duplicate_position');
    else positions.add(position);
    if (durationMs !== undefined && (!Number.isSafeInteger(durationMs) || durationMs <= 0)) error(at + '.durationMs', 'invalid_duration');
    if (explicit !== undefined && typeof explicit !== 'boolean') error(at + '.explicit', 'boolean_expected');
    const language = text(track.language, at + '.language', { optional: true, pattern: /^[a-z]{2,8}(?:-[a-z0-9]{1,8})*$/i });
    if (language) {
      try { new Intl.Locale(language); } catch { error(at + '.language', 'invalid_language'); }
    }
    const credits = new Set();
    const contributors = list(track.contributors, at + '.contributors').map((credit, j) => {
      const field = `${at}.contributors[${j}]`;
      const { partyId, role } = shape(credit, field, ['partyId', 'role']);
      const id = ref(partyId, field + '.partyId', parties);
      if (!roles.includes(role)) error(field + '.role', role === undefined ? 'required' : 'invalid_role');
      else if (id) {
        const pair = id + ':' + role;
        if (credits.has(pair)) error(field, 'duplicate_credit');
        credits.add(pair);
      }
      return { partyId: id, role };
    });
    return {
      position,
      title: text(track.title, at + '.title'),
      artistIds: refs(track.artistIds, at + '.artistIds', parties, 1),
      contributors, durationMs, explicit, language,
      isrc: text(track.isrc, at + '.isrc', { optional: true, pattern: isrc }),
    };
  });
  return {
    submissionKey, errors,
    metadata: errors.length ? undefined : {
      provenance: { source: 'synthetic', reference },
      parties, labels, rightsHolders,
      release: { title, type: release.type, artistIds, labelId, rightsHolderIds, upc: barcode },
      tracks: tracks.sort((a, b) => a.position - b.position),
    },
  };
}
