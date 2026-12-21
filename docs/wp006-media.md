<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:33afb7329f46666d3f65df1f2895a7157a5ca65780c591770c1c15b7bcabf880 -->

# WP006 • Local test audio

Historical baseline. WP007 adds controlled versions and supersedes the single-original and recovery limits below. See [version management and recovery](wp007-versions.md).

<!-- /coderabbit-ai-generated:v1 -->

Use [WP005 staff and storage setup](wp005-operations.md) with Node 24. The operator configures MAX_MUSIC_TEST_TERRITORY (US by default; CA and GB also supported). This is a synthetic test parameter, not a geolocation check. Restart after changing it. No external provider, downloaded media, npm dependency, executable codec or migration is needed.

## Staff workflow

1. Administrator: provision distinct Catalog Editor and Rights Reviewer accounts. Neither administrative nor auditor access includes listening. Keep synthetic passwords outside the repository.
2. Editor: submit synthetic metadata including a holder, then under Media choose the release, recording and a locally generated file. Confirm synthetic provenance. Do not submit commercial audio. Each recording accepts one original; identical bytes cannot be reused, even under another filename. Upload before submitting evidence. Pending or approved reviews lock attachment. New attachments increment the release revision.
3. Submit evidence through the existing queue with the server test territory, usage **preview**, required synthetic references and UTC date window. Confirm recording IDs and media SHA-256 values. The submission captures current attachments. A prior approval with no attachment cannot authorize later audio. A stream scope does not grant preview.
4. An independent reviewer records a synthetic decision and rationale. Uploaders cannot decide their own release even after role changes. No rights decision changes catalog distribution readiness. The test only covers references and synthetic staff attestations; there is no independent proof of authorship or license validity.
5. Editors and reviewers can use the audio control when eligible. Other staff can inspect metadata, checksums, processing history and block reasons. Administrators and auditors can inspect receipt failures and access events in Staff & audit. Sign out after testing.

## Data flow and resource limits

Authenticated POST /admin/upload accepts one multipart form with session CSRF token, release and recording IDs, synthetic confirmation and file. One upload at a time per process, Content-Length required, up to 1 MiB of audio plus 4096 bytes of form overhead. File names are display text only. Reject unsupported or truncated data with no stored original. An over-limit transport request can fail before application audit; authenticated processing errors record a reason. Correct the input and retry.

Only canonical 44-byte RIFF/WAVE headers, uncompressed little-endian signed PCM16, mono or stereo, 8–48 kHz, up to 30 seconds. Extra chunks, floating point, compressed codecs and inconsistent declared lengths, rates or frame sizes are rejected. Every sample is decoded for peak measurement. The v1 preview applies uniform attenuation above peak 16384, without boosting quiet samples. The original stays bit exact. Preview bytes are regenerated in memory on access; their checksum is recorded at processing and compared again on delivery.

WP005's locked, checksummed snapshot has optional assets (technical metadata, source, staff, IDs, hashes, readiness), originals (UUID to base64), and release media references. Original, processing history and catalog association commit together. Original bytes are never included in the dashboard. Limits: 32 originals and 4 MiB of original bytes per store, before base64 overhead. Synchronous processing and snapshot rewrites, including on range reads, suit short local tests only. Monitor audit growth. There is no deletion or replacement workflow.

## Access controls and recovery

GET or HEAD /admin/play?id=… requires a current named staff session on each request. The opaque ID is a catalog lookup only; no path resolution or static mount. The server checks role, restricted release and track links, current decision, evidence binding, checksum, recording, territory, preview usage and dates. One standard byte range is supported (206; invalid range 416). The response is same-origin and private/no-store. Access is audited before bytes leave the server. Expiration, logout or revocation blocks subsequent requests; already buffered bytes cannot be recalled. This is neither DRM nor public distribution.

Follow WP005 offline backup and restore instructions for the entire private catalog.json. Include originals and audits in the same protected copy. Verify independent backup digests before restoring; preserve damaged data and never reset a missing store to recover it. Snapshot corruption blocks normal access. A failed original or preview checksum during playback quarantines that asset and logs the failure. Stop writers and restore a verified matching snapshot; reconcile newer rights changes and revocations before allowing staff back. Verify recording IDs, both hashes, range access and a denied request. There is no auto-repair. A filesystem administrator can alter the snapshot; checksums detect accidental damage, not malicious rewriting. No durability guarantee across sandbox destruction.
