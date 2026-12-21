<!-- coderabbit-ai-generated:v1 -->

# MAX MUSIC INC. · WP011-B listener continuity

Node 24 · local synthetic use only. Start with `PORT=3012 npm run listen`, visit /listen. For an isolated demo, set MAX_MUSIC_LISTENER_DIR to a new path. Preserve that directory for restart. The default remains ~/.max-music-listener. No external dependencies or migrations. Use invented aliases and disposable passphrases.

## Layout

- scripts/listen.js still separates catalog and library. src/listen/http.js projects only the WP011-A fixture catalog, invokes src/listen/continuity.js and uses the existing listener session domain. The library contains no staff or release authority.
- On first WP011-B open, an intact legacy listener store is validated and enrolled with the WP008 ledger and a known fixture-ID set. This is a local write: retain the original before first use. The witness directory is library.authority alongside library. A legacy source has only its earlier checksum and audit history; enrollment cannot attest to its pre-enrollment correctness. Never downgrade an enrolled store.
- After enrollment, openStorage verifies the snapshot, ledger, committed projection, exact witness and absence of a pending marker. Each committed change is audited. A writer lock, flushed temporary files, atomic renames and the pending marker protect against interrupted commits. A mismatched pair or orphan fence requires review, not automatic cleanup.
- The application retains queue, current version and position, volume, mute, repeat and shuffle. A refreshed page starts paused. The library derives recent previews from eligible access events. Profile offers a JSON library export, deactivation and a deletion request. Both closure actions retain records and deny login; neither is legal erasure.
- Run `npm test`. For offline recovery stop the process and use scripts/listener-recovery.js against the **library** directory only. Snapshot uses an independently held operator's public key; stage emits exact bytes for review and signature. Recovery requires the current complete private witness. Never reset the catalog, copy a snapshot over a live store, clear a pending marker or edit a witness. See the WP011-B recovery procedure for command arguments and refusal conditions.

One private local writer, one host. Not independently backed up. Do not expose this listener or its files to production traffic.