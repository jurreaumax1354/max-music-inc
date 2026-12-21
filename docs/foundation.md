<!-- coderabbit-ai-generated:v1 -->

# WP003 foundation record

## Decisions

- Start in the commissioned checkout with the Node 24 standard library. No service credentials or dependency downloads are required.
- Keep the development HTTP process on loopback. Local readiness does not imply dependency or production readiness. A production deployment needs a separate approved runtime and environment readiness contract.
- Store no account, rights or media data in this slice. Build licensed playback later around independent identity, private storage, scope-limited grants and a versioned rights record. Enforce deny behavior before connecting delivery.
- Existing MAX services may supply specific capabilities only with a verified contract, separate identity/data access and explicit authorization. No MAX resources were connected.

## Evidence

| Check | Observed result |
|---|---|
| Read-only GitHub metadata and branch list | Owner type User, public repo, no branches; no authorized MAX organization verified. Git advertised no HEAD or branches. |
| `npm test` (Node 24.21.0) | Two passing tests: local probes, rejected routes/methods, shutdown, rejected production mode and invalid ports. |
| Local HTTP and shared Chromium Preview | Root identified development scope and `/readyz` returned local readiness. |
| Production services, provider tenancy, spend, rights, and failover | Still outstanding; local observations provide no assurance for these. |

## Next execution

1. Confirm GitHub owner, visibility and written remote initialization scope; request the read-only MAX estate evidence.
2. Continue local synthetic catalog and rights policy verification. Preserve boundaries and draft API/data contracts for reviewed fixtures.
3. Obtain approval for independent staging tenants and budget. Test identities, backup/restore, provider boundaries and authorization before attempting a production release.
