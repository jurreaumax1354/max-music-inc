<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:00f7bc3725e0815ddd9ddc6e8d97f4b0fccb3024ff6e17a805ed4ab114c56859 -->

# WP004 catalog and ingestion

Historical WP004 baseline. For current persistence, named login, roles and recovery, see [WP005 operations](wp005-operations.md).

<!-- /coderabbit-ai-generated:v1 -->

## Local operation

Use Node.js 24 and the repository's `npm start` / `npm test` scripts. With no operator key, the WP003 service works as before and the staff routes return 404. To enable the staff plane locally, provide a random operator key of at least 32 characters in `MAX_MUSIC_ADMIN_KEY` from a private shell or key file, then start with `NODE_ENV=development npm start`. Open `http://127.0.0.1:3000/admin`, sign in and submit the sample or your own synthetic JSON. In the task Preview a local key file is kept outside the checkout. No software install, cloud account, or production storage is needed.

## Model and workflow

| Entity | Relationship or policy |
|---|---|
| Party, label and rights holder reference | Each submission defines names with local IDs. Releases and recordings reference party IDs for artists; a recording can credit a party in multiple distinct roles. A label and rights holder list are optional release references. These are submitter claims only. |
| Release | One album, EP, single, or other release per submission. Server assigns its catalog ID. Release holds source provenance and optional UPC. |
| Sound recording and release-track link | Server assigns a recording ID; the release holds ordered position-to-recording links. Positions must be unique and form 1…N. Optional fields include positive duration in ms, boolean explicit flag, language tag and ISRC. Recorder identities are release scoped; no cross-release matching is performed. |
| Ingestion submission | Server assigns a UUID. A client-supplied `submissionKey` identifies one attempt per process. Reusing a valid key produces HTTP 409 with a link to the original record even if the incoming payload differs or the first attempt was rejected. Use a new key for correction. The system does not infer semantic duplicates under different keys. |

The service starts a submission in draft, records receipt, changes it to submitted, validates it and records field paths and error codes. An invalid submission becomes rejected and requires correction. A valid submission passes through validated and creates a restricted release, then remains restricted pending human review. Draft is an internal state observed as the source of a transition; there is no save-draft or approval UI. Audit events are ordered by sequence and stamped in UTC. They show receipt, validation start/completion/failure, state changes, catalog creation and the reason for human review. This create-only package has no catalog updates.

Missing required values are flagged explicitly; absent optional values remain unknown (for example, missing explicit content information differs from explicit=false). Language and identifier checks are syntactic; there are no external lookups, identity assertions or rights verification. Provenance is recorded as a self-declared synthetic source. No audio, URLs, files or external media are fetched or processed. Every accepted release has `rightsStatus: unverified` and `distributionReady: false`.

## Security, limits and handoff

- WP003 still listens on loopback and refuses production. The staff application is separately gated by a configured local operator key, a process-scoped random HttpOnly/SameSite=Strict cookie on `/admin`, a form token for ingestion, and browser cross-site checks. The shared operator identity is solely for local synthetic verification: it provides no named accounts, audit attribution, production-grade session management or secure ingress.
- The UI escapes submitted text, limits content via CSP, and uses no external scripts. The store limits payloads to a 64 KiB form and process capacity to 100 submissions, with bounds on fields and collections. Malformed JSON and unauthorized requests are rejected before creating ingestion records. Invalid raw payloads, operator keys, and cookies are excluded from application audit events and console output. Synthetic names and validated metadata are visible to signed-in operators only.
- Catalog, submissions, duplicate keys, history and session state are in memory and reset on process restart. There is no database, migration, retention guarantee, tamper-resistant audit, schema alteration, playback or publish endpoint. Do not enter actual personal information, credentials or commercial metadata.
- Private GitHub publication remains a requirement. Last verified WP002 metadata showed a public personal remote; WP004 made no GitHub writes. Confirm an authorized private owner/destination before any publication.
- Recommended next package: durable local catalog and audit design with authorized storage, named independent staff roles, and synthetic rights review. Obtain separate approval before schema changes, commercial catalog intake, external provisioning or distribution.
