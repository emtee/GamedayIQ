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
