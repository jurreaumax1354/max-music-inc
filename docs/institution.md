<!-- coderabbit-ai-generated:v1 -->

# MUSIC-ENTERPRISE-01 · Local operator runbook

Run only with synthetic inputs. This is a bounded institution workspace, not a licensed service. The existing rehearsal and listener scripts retain their old fixture workflows; the new entry does not import the showcase.

## Start and custody

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:c4792a23e434b82392490099f42ac0dca9cb83a48aa1c1ea268e55d16cce9f01 -->

Node 24 and local FFmpeg with libvpx-vp9 and libvorbis are required for all desks. From the repository root use npm run institution with MUSIC_ROOT pointing to a **new**, absolute, private path outside the checkout, MUSIC_ID (lowercase slug), MUSIC_MODEL, MUSIC_OWNER and MUSIC_OPERATOR. PORT defaults to 3035. Bind only to loopback. Use different paths, IDs and ports; do not share the OS account between actual custodians. The app does not establish external identity, encrypted storage or OS isolation.

<!-- /coderabbit-ai-generated:v1 -->

|MUSIC_MODEL|MUSIC_OWNER|MUSIC_OPERATOR|Control|
|---|---|---|---|
|max-owned|max|max|Institution sponsor|
|client-owned|client slug|same client slug|Client sponsor; no MAX login|
|max-managed|client slug|max|Set MUSIC_DELEGATION to an agreement reference. Sponsor grants delegate duration in milliseconds, maximum one day; 0 ends access.|

Open http://127.0.0.1:3035/enterprise. The creating operator controls the private authority.json in the chosen root. Use only the assigned role’s key. Never share the file, log keys, copy an authority between instances, or put state in Git. Access is per synthetic role, not individual professional authentication. A role change requires signing out. Reopening verifies authority and manifest. Keep the root, records and sibling records.authority together. If any is lost or inconsistent, stop; never regenerate over existing data.

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:01ccaeccfbb9aae9c628be631475c33d6747ff08b74100648e02d60db839b771 -->

## One integrated free project

<!-- /coderabbit-ai-generated:v1 -->

References are IDs from results and workspace records. Use the current revision; on conflict refresh and inspect state before retrying. For protocol examples see test/institution.test.js. All mutations use POST /enterprise/action with session, X-Enterprise-CSRF, {op,input,revision,key}. Reads use the same endpoint except GET /enterprise/state. Duplicate command keys do not reissue media.

1. Sponsor creates artist and label parties and invites their role accounts. Each enrolls. Sponsor creates a mandate including sponsor, producer, reviewer, artist, label, editor and icv. Reviewer approves. Artist submits brief against label party and mandate.
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:57791c346a2a0dda250e2c2d4ba089e1d61158bb31650f286818ebf6e21f9f96 -->

2. Enrolled label calls authorizeProject with the project and deadline. No purchase or subscription. Sponsor creates project agreement in synthetic units per qualifying use and artist basis points. Reviewer approves.

<!-- /coderabbit-ai-generated:v1 -->
3. ICV submits R6 evidence. Reviewer uses the returned digest, active decision, reason, all critical checks and score ≥90. Metadata validation must accept the project and reject a missing track list. Producer assigns the resulting qualification, ICV runs metadata-v1, reviewer accepts job. No other role card grants tools. Hold or revoke through Review qualification; use Escalate task and Review escalation before reassignment.
4. Producer uploads synthetic canonical mono PCM16 WAV at 8000 Hz, at least 2 seconds, credited to the project artist. Reviewer checks digest and evidence before accepting. Producer creates a stage with two one-second camera cuts. Upload and generated outputs share the 1 MiB local quota; history counts. The application does not record microphones.
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:ebb509c20fa64a94ab30a58d4335ac4057c497080d4f428a2354635aeba7e1d1 -->

5. Use Open desk on the active project card. S14 requires the agreement and job; allow enough time for production. Artist runs S01–02, producer S03–09, S12, S11, S10 and S13 in board order. Review output retrieves S02/S04 MIDI, S06/S07/S08/S09 WAV or S10 WebM. Return work invalidates dependent outputs and preserves prior records. Reviewer runs S15; label accepts final project pin. Invoicing is disabled.

<!-- /coderabbit-ai-generated:v1 -->
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:45451e6ffe58fa97f7f6a5f093d3d789d1ab8a11fefdd7870afa7d438fb6fc3e -->

6. Editor lists that exact pin. Reviewer licenses named sources, scope and times within mandate. Local listener territory is US. Editor distributes to the local inbox; industry confirms the delivery digest. Listener may search, save queue, play and inspect the camera frames. Play records one synthetic usage per edition, listener and UTC day; downloaded bytes cannot be recalled. Finance reconciles; reviewer closes; finance can reverse by compensating entry. Artist or label disputes, reviewer resolves. Withdrawal denies subsequent playback and recalls the local delivery.

<!-- /coderabbit-ai-generated:v1 -->

## Operations, handover and incidents

Support processes the earliest outstanding event ID in order. Duplicate consumption is harmless; on a gap, stop, compare audit and storage witness, and preserve the root. Never clear the pending fence by hand. Use sponsor metrics, reviewer audit, and support cases to track work. Do not treat a completed event as evidence of an external side effect. This bounded store has a 4,000-command ceiling. Stop rather than increase limits.

For a restricted checkpoint, pause business writes, have recovery submit checkpoint and reviewer submit approveCheckpoint with matching ID and tip. A trusted local operator can call restrictedCopy(store, checkpointId, newPrivatePath) from src/institution/local.js on the returned initialize().store. Keep the returned digest separately. Any intervening revision requires a new checkpoint. Verify the copy by comparing hash(fileText), parseSnapshot(fileText), expected tenant, recoveryHold and audit tip against independently recorded evidence. The copy is intentionally not bootable. This does not prove independent custody. No promotion, automatic restore or transfer of keys.

Before transfer collect a verified checkpoint, reconcile all usage, document exceptions and secure the successor's acceptance. Transfer records the successor, blocks further writes and disables delegated operators. This is a terminal local freeze, not a copy to a successor. No deletion, provider calls or live access transfer. Keep original evidence. For an incident suspend affected actors, revoke mandates and withdraw editions before freezing. Preserve evidence and require separate owner approval for any restoration.

Run npm test -- --test-concurrency=2 for regression. Require actual owner-approved MII and Virtualization contracts, isolated provider evidence, native GPU tests and independent custody before considering hosted operation. No external port is enabled here.