# Implementation ledger
[Project narrative and requirements](README.md)

## Unreleased

### 2026-12-02 · Inception
Preserved the founder’s final requirements. First milestone is a local demonstration with guest education and confirmed roster analysis. Live feeds, public access and billing require separate validation.

### 2026-12-02 · Decision engine
Added deterministic guest education, practice choices, reviewed roster parsing and a factual roster audit. Production projections remain gated on data rights and freshness. Verification follows in the local milestone.

### 2026-12-02 · Local companion
Built Ionic React guest chat, roster review, optional local Tesseract OCR, SQLite sessions and recovery-key profiles. The confirmed roster and scoring settings feed the same deterministic engine used by the standalone preview. Seven Node tests and two process-level HTTP tests passed, including OCR of a synthetic roster, confirmation, profile isolation, resume and deletion.

### 2026-12-02 · Goal-sensitive comparison and verification
Managers can compare two confirmed, same-position players using their own point ranges and an open-slot eligibility check. A downside or upside goal selects the corresponding estimate. Ties stay ties. A roster older than seven days requires refresh. Added PNG install icons, a self-contained preview and a mobile Chrome smoke command.

Verified a clean locked install, production build, nine Node tests (rules, privacy and React/Ionic controls), and two real HTTP integration tests (including successful local image OCR). The HTTP tests start the application in a separate process, exercise HTTP over an inherited connected socket and stop it. Rendered-control tests use a simulated DOM. No visual viewport or physical-device acceptance is claimed.

The managed terminal denied binding a TCP port. Chrome exited during launch, and the integrated browser disallowed local file URLs. No web server remains listening. Run the browser smoke with the server listening to finish viewport acceptance. SSH port 22 was denied before host identification; server capacity and remote deployment remain pending. Local history starts at 209668a, followed by 01eff63 and 2d342d3. No remote push or release tag.

### 2026-12-02 · Data and identity
Applied schema migration 1 to the existing local database. Backfilled random public profile identifiers and imported a 2026 nflverse-derived snapshot of 866 players, 3,783 weekly lines and 272 scheduled games. Added source timestamps and transactional refresh, Google credential verification and an authorization-gated Sleeper importer.

### 2026-12-02 · Manager experience and provider verification
Implemented the final GameDayIQ identity and tagline, device/light/dark preference, player search and detail cards, captured NFL game stats, roster-to-player navigation, catalog-assisted roster drafting and week-specific opponent/history cards. Added a confirmed-available waiver shortlist, evidence-based chat, optional local Ollama intent routing and six-hour shared data refresh. Google SSO uses signed credentials, per-session nonce consumption and session rotation. Schema 2 adds opt-in trial deadline reminders, deduplication, local delivery preview and unsubscribe.

Ran both migrations locally. Fourteen Node tests and four process-level HTTP tests passed. One HTTP suite drove React/Ionic controls in a simulated DOM through a separate running Node server and temporary SQLite database. Covered verified signatures with local signing keys, guest continuity and replay rejection, roster confirmation, player search, sourced chat, light theme, OCR, reminder quiet hours, deletion and refresh rollback. Sleeper responses were simulated for adapter tests. The live NFL files were retrieved through GitHub and normalized. Direct refresh from the managed terminal failed DNS resolution and preserved the snapshot.

The time-ordered baseline comparison covered 2,206 player games. Prior-three mean error was 4.94 PPR points, season-to-date 4.70, and previous game 5.89. Browser smoke could not launch Chrome; normal listener startup received EPERM and the in-app browser reported connection refused. Google Web client ID, live approved Sleeper access, local model and mail transport were unavailable. No public deployment or outgoing mail.

### 2026-12-02 · Local startup and first publication
Added a macOS launcher that resolves the checkout before starting npm and reuses the existing SQLite database. Documented recovery from a stale or inaccessible working directory, Google test origins and guest continuity. Rechecked the signed-account and session tests. Local port binding remains restricted in the managed terminal.

### 2026-12-02 · Workspace recovery and repeat verification

Materialized tracked files from `df8b8ad` into the requested empty workspace, preserving the original repository. Destination Git metadata remains read-only: fetch failed at `.git/FETCH_HEAD`, so no history import, new commit or push is claimed. Preserved the source ancestry in `GameDayIQ-history.bundle` for recovery.

Installed dependencies, migrated schema 2 and passed `npm run verify`: production build, all 14 Node tests and all four process-level HTTP tests, including OCR. Expanded the acceptance script to mobile 390 × 844 and desktop 1440 × 900 with identity reload, reviewed real-player roster, recommendation, statistics, both themes, save/recovery and deletion. Syntax checked; browser execution remains unverified.

Runtime blockers reproduced: `npm start` → `listen EPERM 127.0.0.1:8765`; actual in-app browser → `ERR_CONNECTION_REFUSED`; Chrome test launch → `SIGABRT`. No listener or pushed milestone exists. Next step requires a session with Git metadata writes, loopback listening and Chrome execution, followed by the browser acceptance pass and incremental commits/push. Google client configuration and wider beta gates remain as recorded above.

### 2026-12-02 · Local MVP acceptance

Verified Git object and ref writes, a loopback HTTP listener and installed Chrome launch. Imported the seven original commits through `df8b8ad` from the local bundle, preserving workspace edits and the source checkout. Kept the bundle and SQLite databases out of Git.

Passed `npm ci`, `npm run migrate` and `npm run verify` with schema 2, 866 bundled players, the production build, 14 Node tests and four HTTP integration tests including OCR. `npm run test:browser` passed in Chrome at 390 × 844 with touch emulation and 1440 × 900 on a disposable SQLite database. Both viewports covered guest identity after reload, beginner practice, roster review and audit, estimates and lineup eligibility, player search and dated statistics, light and dark persistence, first save preserving the guest ID, roster recovery, deletion and rejection of the old recovery key. Fixed browser test selectors and added a check for the visible statistics source and date.

Live Google sign-in, physical iOS and Android acceptance, licensed injury and lineup-lock data, and hosted beta validation remain open. `npm audit --omit=dev` found zero advisories on the locked runtime dependencies. The development dependency advisories remain open. See the [beta requirements](README.md#before-inviting-beta-users).
