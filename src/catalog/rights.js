import { createHash } from 'node:crypto';

const evidenceHash = evidence => createHash('sha256').update(JSON.stringify(evidence)).digest('hex');

export const approved = 'APPROVED_FOR_DEFINED_SCOPE';
export const pending = 'PENDING_REVIEW';
export const outcomes = [approved, 'NEEDS_EVIDENCE', 'REJECTED'];
const date = (value) => {
  if (!/^\d{4}-\d\d-\d\d$/.test(value)) return false;
  const time = Date.parse(value);
  return Number.isFinite(time) && new Date(time).toISOString().startsWith(value);
};

export function status(release, today) {
  if (release.rightsStatus === approved && release.evidence.until <= today) return 'EXPIRED';
  return release.rightsStatus === 'unverified' ? 'NOT_SUBMITTED' : release.rightsStatus;
}

// Synthetic comparison only. Playback also requires a named role and the reviewed media checksum.
export function matchesScope(release, territory, usage, today) {
  const scope = release.evidence;
  // WP006 decisions predate the digest and have no separate media snapshot.
  if (release.decision?.media && (!scope || release.decision.evidenceHash !== evidenceHash(scope))) return false;
  return status(release, today) === approved && scope.from <= today &&
    scope.territory === territory && scope.usage === usage;
}

function evidenceFor(release, form) {
  const refs = ['composition', 'master', 'document'];
  const scope = Object.fromEntries([...refs, 'territory', 'usage', 'from', 'until'].map(k => [k, form.get(k)]));
  const deficiencies = refs.filter(k => !/^syn-[0-9]{1,16}$/.test(scope[k] ?? ''));
  if (!['US', 'CA', 'GB'].includes(scope.territory)) deficiencies.push('territory');
  if (!['preview', 'stream'].includes(scope.usage)) deficiencies.push('usage');
  if (!date(scope.from) || !date(scope.until) || scope.from >= scope.until) deficiencies.push('dates');
  if (!release.rightsHolderIds.length) deficiencies.push('rights holders');
  return {
    ...scope, media: structuredClone(release.media ?? []), deficiencies, releaseId: release.id, title: release.title,
    holders: release.rightsHolderIds, recordingIds: release.recordings.map(r => r.id),
    contributors: release.recordings.map(r => ({ artists: r.artistIds, credits: r.contributors })),
  };
}

export function changeRelease(release, action, form, actor, today) {
  const current = status(release, today);
  const revision = release.revision ?? 0;
  if (form.get('revision') !== String(revision)) return 'Stale revision. Reload before acting.';
  if (action === 'decide') {
    const decision = form.get('decision');
    const rationale = form.get('rationale')?.trim();
    if (actor === release.submittedBy || actor === release.createdBy || actor === release.editedBy ||
        release.media?.some(m => m.actor === actor || m.activatedBy === actor)) {
      return 'Independent reviewer required.';
    }
    if (!rationale || rationale.length > 500) return 'Provide a reason or outstanding question.';
    const allowed = current === approved ? ['REVOKED'] : current === pending ? outcomes : [];
    if (!allowed.includes(decision)) return 'Invalid decision for current state.';
    if (decision === approved && (release.evidence.deficiencies.length || release.evidence.until <= today)) {
      return 'Incomplete or expired evidence cannot be approved.';
    }
    release.rightsStatus = decision;
    release.decision = {
      decision, media: structuredClone(release.evidence.media ?? []),
      evidenceHash: evidenceHash(release.evidence), rationale, reviewer: actor, at: new Date().toISOString(),
    };
  } else {
    if ([pending, approved].includes(current)) return 'Resolve or revoke the active review first.';
    if (action === 'edit') {
      const title = form.get('title')?.trim();
      if (!title || title.length > 160 || /[\x00-\x1f\x7f]/.test(title)) return 'Invalid release title.';
      release.title = title;
      release.editedBy = actor;
      release.rightsStatus = 'NOT_SUBMITTED';
      delete release.evidence;
    } else {
      release.evidence = evidenceFor(release, form);
      release.submittedBy = actor;
      release.rightsStatus = pending;
    }
    delete release.decision;
  }
  release.revision = revision + 1;
}
