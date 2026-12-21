<!-- coderabbit-ai-generated:v1 -->

# WP005 • Local catalog operations

This supersedes the WP004 in-memory operating instructions. Node 24, local HTTP on 127.0.0.1 only. No installation or database migration. The staff plane requires MAX_MUSIC_ADMIN_KEY (at least 32 characters); otherwise those routes remain disabled. Generate an individual random bootstrap key outside Git. Example for a fresh private shell:

```sh
umask 077
node -e "require('fs').writeFileSync(process.env.HOME+'/.max-bootstrap',require('crypto').randomBytes(32).toString('hex'),{flag:'wx',mode:0o600})"
MAX_MUSIC_ADMIN_KEY="$(cat "$HOME/.max-bootstrap")" NODE_ENV=development npm start
```

Open http://127.0.0.1:3000/admin. Use local-operator with the private key. The task Preview uses a separate private file at $RUNTIME_ROOT/wp005-preview.key. Keep it with one custodian. The compatibility login omitting a name maps to this same bootstrap identity. Rotate by changing the environment key and restarting. No key is copied into the snapshot. The bootstrap administrator retains WP004 ingestion. Other administrators handle staff and inspection only.

## Staff procedure

1. In Staff & audit, create independent synthetic IDs (3–32 lowercase letters, digits and hyphens; start with a letter). Use unique random passwords of 16–128 characters. For an existing ID, leave password blank to change the role or choose disabled. Changes invalidate prior sessions at the next request. Self changes and modification of the bootstrap identity are blocked. Lost passwords require disabling the old ID and creating another.
2. Catalog Editor: ingest synthetic JSON, inspect field errors and history, correct the release title before review, and submit evidence. Duplicate submission keys persist across restarts, including failed attempts; use a fresh key for correction. Title edits retain release and recording IDs. Other metadata corrections require a fresh submission. There is a 100 submission limit, including rejections.
3. Supply separate composition, master and document references (syn- plus 1–16 digits), at least one release rights-holder ID, a territory (US, CA or GB), usage (stream or preview), and UTC dates. The dashboard captures all recording IDs and credit references. Supply only synthetic data. Missing and malformed fields appear as deficiencies. State advances from NOT_SUBMITTED to PENDING_REVIEW. Missing references are never evidence of ownership.
4. Rights Reviewer: inspect the submitted snapshot and record a reason or outstanding questions for NEEDS_EVIDENCE, REJECTED or APPROVED_FOR_DEFINED_SCOPE. Decisions bind to one release revision and its entire evidence set. Only the stored evidence counts. A creator, submitter or last title editor cannot decide that review. Pending and approved releases cannot be edited. A reviewer can revoke approval with a reason. Scope is exact and time bounded (inclusive effective date, exclusive expiration date); expiration is evaluated on access, recorded on the next authenticated dashboard or catalog action, with no background timer. After revocation, expiry, rejection or evidence request, editors can resubmit; prior versions remain in audit. Neither a scope match nor a synthetic approval changes the restricted catalog state or grants distribution.
5. Auditor: inspect the catalog, submissions, rights queue, staff list and activity history. All roles can inspect the shared synthetic catalog; only auditors and administrators see the full audit. Sign out when finished.

## Storage and recovery

Development uses $HOME/.max-music-local/catalog.json. Set MAX_MUSIC_DATA_DIR to an absolute dedicated directory outside the checkout to choose another location. A nonexistent directory initializes a new store; verify the intended path before starting. An existing directory must be private (0700) with a valid snapshot. Test mode defaults to an isolated random temporary directory unless explicitly configured. WP004 process memory had no importable file.

Each transaction acquires the writing directory lock, reads and checks the version and SHA-256 checksum, and replaces the snapshot via a flushed 0600 temporary file and same-directory rename. Failed operations discard in-memory changes. Never run concurrent servers against one directory. A lock or I/O failure during operation returns a generic request failure. An existing directory with a missing, malformed or checksum-invalid file stops startup; never delete it to force initialization. WP003 probes measure local process readiness only.

- Backup: stop the process, copy catalog.json to a separate private location with restricted permissions, and record its SHA-256 independently. Keep the bootstrap secret separate. Snapshots contain password hashes and audit metadata.
- Recovery: stop all writers, preserve the damaged directory for diagnosis, and check the backup digest. Copy a verified backup into a fresh 0700 directory as catalog.json with mode 0600. Point MAX_MUSIC_DATA_DIR at that directory and restart. If a crash left a writing lock, remove it only after confirming no process is using the directory and taking a copy. Do not promote temporary files. Verify login, known IDs, submission and decision history and duplicate replay. Changes after the backup are lost.
- The checksum detects accidental corruption; anyone with local file access could rewrite it. There is no independent immutable log, encrypted volume guarantee, offsite backup, power-loss guarantee or verified sandbox retention. Audit grows with use; every dashboard read writes an access event. Monitor disk space. Synchronous file operations and salted scrypt password checks suit a small isolated fixture only.

## Security boundary

Per-login random sessions and form tokens are process-only, expire after 30 minutes, and reset on restart. HttpOnly and SameSite=Strict cookies use /admin on loopback HTTP. No MFA, rate limiter, managed identity, or TLS ingress. Do not share the local port with untrusted apps. The identity administrator is trusted to provision genuinely separate operators; synthetic IDs alone cannot prove human independence. No real evidence validity checks, external services, public catalog, playback, payments or publication. Confirm the authorized private GitHub destination before any publication.
