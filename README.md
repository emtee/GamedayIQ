# GameDayIQ

**Your game. Your edge.**

## Run the current local build

Use Node 22.14 or later with built-in SQLite, npm and Python 3. Tesseract on PATH enables screenshot OCR. A fresh checkout can install and verify the app with:

```sh
npm ci
npm run migrate
npm run verify
npm start
```

Open [GameDayIQ locally](http://127.0.0.1:8765/). With the server running and Google Chrome installed, run `npm run test:browser` in a second terminal. To isolate browser test profiles from your normal profiles, start the acceptance server with `GAMEDAY_DB` set to a disposable SQLite path. By default the server binds to loopback and stores private data in the ignored `gameday.sqlite` file. The standalone fieldbook is an educational offline preview.

### Current workspace verification · December 2, 2026

The workspace `main` branch includes the complete prototype history through `df8b8ad0a047f795c6f9e5c1308238ae3c4784eb`. The bundle restored the original commit IDs while preserving the workspace edits and the source checkout. Git metadata writes, a loopback HTTP listener and headless Chrome launch all passed after permissions changed. [Implementation and verification history](VERSIONS.md)

`npm ci`, `npm run migrate` and `npm run verify` passed with schema 2, 866 bundled players, a production build, 14 Node tests and four HTTP integration tests including screenshot OCR. The signed Google tests use local keys and verify that the first Google sign-in keeps the original guest ID and roster. Live Google sign-in requires `GOOGLE_CLIENT_ID`.

`npm run test:browser` passed in installed Chrome at 390 × 844 with touch emulation and 1440 × 900 on desktop. Both runs verified guest ID continuity, beginner practice, a reviewed roster and audit, a lineup recommendation using the manager’s estimates, player search and dated statistics, light and dark preferences across reloads, saving the original guest ID, recovery, and deletion. The player card and chat label dated results as observations. The lineup form asks for the manager’s own estimates.

### Hosting behind HTTPS

The server listens on loopback only. To serve testers, run a reverse proxy on the same machine that terminates TLS, preserves the `Host` header and appends `X-Forwarded-For`, then start with `GAMEDAY_ORIGIN=https://your.domain`. This accepts that host and origin, marks session cookies `Secure`, rate-limits each client separately and uses the origin in reminder links.

### macOS startup and Google sign-in

An npm failure at `uv_cwd` occurs while Node resolves the shell directory. Open a fresh terminal, run `cd ~`, then enter the checkout again. Verify access with `/bin/pwd -P` and `node -p 'process.cwd()'`. If macOS denies access to a checkout under Documents, enable Documents Folder for the terminal host under System Settings → Privacy & Security → Files & Folders. Quit and reopen that host. `./Start-GameDayIQ.command` installs missing dependencies, builds and starts the server on the existing database.

For optional SSO, configure Branding and Audience in Google Auth Platform, add any external test users while in Testing, and create a Web application under Clients. Register `http://localhost` and `http://localhost:8765` as JavaScript origins. Start with `GOOGLE_CLIENT_ID='your-web-client-id' ./Start-GameDayIQ.command` and open the localhost spelling in the browser. Google returns the credential to a JavaScript callback. Use the same browser origin for guest activity and sign-in to preserve its cookie. [Google setup](https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid)

### What works

- **Guest continuity and authentication.** A random 128-bit public profile ID identifies the manager independently of a 256-bit session bearer. SQLite stores a digest of the bearer. HTTP-only same-site cookies expire after seven days. A recovery key or Google sign-in saves the profile. First Google sign-in preserves the same profile ID and roster, rotates the session and revokes previous guest recovery credentials. Returning Google sign-ins resume the matching account by provider subject. Users can export and delete their context.
- **Roster and player screens.** Fresh visits default to dark. My session offers Light, Dark, and Device setting. The Companion home includes a question field, four football starters, and the two most recent distinct questions from the current session. Selecting a question reopens the existing exchange. The composer accepts roster screenshots (PNG/JPEG) and roster text files (.txt/.tsv) for review. Browser dictation fills the editable question field where supported. Player profiles organize the latest observed game, game logs, and team schedule into three views. Search the real 2026 NFL snapshot by player or team, open a stat card, see recent PPR results and schedules, and discuss a player. A player card can start a reviewed roster draft. The top-right menu opens Companion, My roster and Players. Roster review checks names and positions before saving, with inline corrections. My roster groups starters, bench, availability and entries needing review, with selectable weeks 1–18. Confirmed personal rosters retain scoring and roles. Matchup weeks show opponents and prior game averages under the selected format. Identity matches require exact name and position. Use manual correction for unresolved players.
- **Decision support.** Matchup comparisons respect eligibility and lineup-lock confirmation. Waiver shortlists evaluate names the manager confirms as available, exclude their existing players and show historical ranges. The practice roster is fictional and labeled. No remote league write endpoints are used. NFL news, injury status and precise lineup locks still need timely licensed data.
- **Data pipeline.** Migrations 1 and 2 run at startup or through `npm run migrate`. A real normalized local snapshot supplies 866 players, 3,783 weekly player lines and 272 scheduled games. A shared refresh runs on listener startup and every six hours. `npm run data:sync` refreshes on demand. Source timestamps are independent of retrieval time. SQLite swaps completed snapshots transactionally and rejects older versions. The roster, schedule and statistics in the bundled files were generated November 24, 27 and 28 respectively. [Data sources and fields](data/README.md)
- **Evaluation.** `npm run data:backtest` uses only previous appearances to predict the next observed PPR game. In 2,206 held-out player games from this snapshot, mean absolute errors were 4.94 for the previous-three mean, 4.70 for the season-to-date mean and 5.89 for the previous game. This excludes unrecorded appearances and injury absences. The product labels these averages as history.
- **Model integration.** Set `OLLAMA_MODEL` to an already installed local model to enable optional intent classification at the fixed loopback Ollama chat endpoint. Only allowlisted intents affect routing. The answer uses database evidence and game rules. A missing or slow model falls back to deterministic routing. No remote inference key or paid usage is configured.
- **Optional Google SSO.** Create a Google OAuth Web application and register the exact JavaScript origin used by the browser, such as `http://127.0.0.1:8765` or `http://localhost:8765`. Set `GOOGLE_CLIENT_ID` in the server environment before starting. The settings screen loads Google Identity Services after the user chooses sign-in. The server verifies the Google signing key, issuer, audience, expiration, issuance time and a single-use session-bound nonce. No client secret is used. [Google Identity Services](https://developers.google.com/identity/gsi/web/reference/js-reference)
- **Optional fantasy platform import.** Sleeper read-only import resolves username, league, roster ownership, starters and reception scoring. It returns an editable draft. Use `SLEEPER_AUTHORIZED=1` only once permission for the intended deployment is established. Otherwise manual, screenshot and catalog-assisted roster creation work. [Sleeper API](https://docs.sleeper.com/)
- **Trial reminders.** Set `PRO_TRIAL_IDS` to comma-separated local profile IDs. Saved trial profiles can opt into a deadline reminder with a specified email address, local deadline and UTC quiet hours. SQLite deduplicates each recipient/deadline. The default is a local delivery preview. `GAMEDAY_SENDMAIL=1` enables an explicitly configured local sendmail transport. Delivery and unsubscribe links need a reachable deployment origin before public use. Delivery errors remain visible for review.
- **Verification coverage.** The multi-process HTTP suite exercises React controls in a simulated DOM against a running backend. Playwright drives installed Chrome against the loopback listener. Physical phones, a real Google account, live fantasy provider access, mail delivery and native install remain open. [Verification history](VERSIONS.md)

### Before inviting beta users

Complete iOS Safari and Android Chrome acceptance for keyboard, safe areas and installation. Obtain provider permission and validate timely injury, news and lineup-lock data. Verify live Google sign-in, invite access, HTTPS, mail delivery and unsubscribe, backups, restore and rollback on the deployment host. Additional beta work includes material-change alerts, configurable league-specific rules, activation, retention and cost metrics, and feedback and pricing validation with real managers. `npm audit --omit=dev` reported zero advisories. The full audit flagged development dependencies, including Vite and `ws`. The earlier estimates and requirements below preserve the original project narrative.

## Initial local prototype · superseded by the current implementation

GameDay IQ opens directly into guest chat. The four starters lead to roster review, playoff preparation, a season-context lesson and beginner education. A manager can paste a roster or upload a cropped PNG/JPEG, correct the extracted rows, review each player and confirm an audit. For an open lineup slot, compare two eligible players using your own point ranges and your matchup goal. A rookie can work through a fictional WR comparison without registering. All transactions stay on the original league platform.

### Run locally

Use Node 22.14+ with built-in SQLite, npm and Python 3 for the HTTP verification suite. Tesseract on PATH enables screenshot reading. Manual input works independently.

```sh
npm ci
npm run build
npm test
python3 tests/http_smoke.py
npm start
```

Open http://127.0.0.1:8765. With the server running and Google Chrome installed, run `npm run test:browser` in another terminal for the 390 × 844 viewport smoke. The server only listens on loopback. After building, opening `dist/fieldbook.html` directly provides an in-memory preview with the same lessons and roster review. Saved profiles and image extraction require the server.

### Implementation decisions and remaining gates

- **Architecture.** Ionic React owns shell and scrolling. Tailwind and custom CSS implement the charcoal/lime design. Capacitor has a web build configuration. The local server uses Node HTTP and SQLite to run with the cached toolchain and share the decision engine across transports. FastAPI, Postgres and Docker remain deployment proposals. No inference API, remote analytics or paid dependency is configured.
- **Evidence.** The companion supplies local rules-based lessons and user-confirmed facts. The WR exercise uses fictional players. A roster audit flags confirmed bye, out and locked statuses, counts coverage and explains missing inputs. Unknown scoring is explicit. Derived player keys identify import rows locally. Canonical NFL IDs, current statistics, injury checks and real playoff schedules require validated feeds.
- **Privacy.** Profiles use random recovery keys and HTTP-only same-site session cookies. The server retains key hashes and up to 24 exchanges. Sign-out revokes the session, deletion removes the profile and its sessions, export produces JSON. Guest expiry is seven days with cleanup on guest creation. SQLite contains plaintext conversation and roster data on the local machine. OCR pipes images to Tesseract. Only aggregate daily operation counts are recorded as metrics.
- **Verification.** See [VERSIONS.md](VERSIONS.md) for test outcomes and limits. This checkout was initialized against the founder’s empty GitHub repository. The project root in the managed session had read-only Git metadata, so the checkout lives in its own writable subdirectory.
- **Hosting decision.** The configured Hetzner alias resolved, but SSH to port 22 was denied locally before a handshake. Host identity, CPU/RAM headroom, disk, service isolation, bandwidth, backups and restore remain unverified. No deployment was attempted. Before enabling remote access, inspect the host, stage a separate service/database, verify TLS, backup restoration and rollback, and run a representative load test.
- **Next product milestones.** Validate device keyboards, layouts and installability. Extend the rule set with confirmed lineup slots, waiver availability, longer-term preferences and opponent context. Verify data rights, freshness and a baseline backtest before live recommendations. Trial entitlements, opt-in alerts and delivery scheduling, cohort analytics, non-binding pricing tests and user recruitment remain beta work. No billing or live sports feed is active.

The original brief below preserves the rationale, superseded decisions and launch hypotheses in the founder’s document.

## Original product brief, preserved December 2, 2026

# NFL Agentic GM — prototype requirements and launch plan
Date: December 2, 2026 | Status: proposed, not implemented

## Goal
Validate whether US NFL season-long fantasy managers value a proactive, personalized AI general manager enough to return weekly and eventually pay. Start with playoff preparation, not a new fantasy league platform or real-money contests.

## Foundational product principle — preserve the game and personalize strategy
The user remains the fantasy team owner and final decision-maker. The AI acts as a GM, strategist, coach and sounding board: it should increase enjoyment, understanding and confidence rather than remove the competitive decisions that make fantasy football fun.

- In standard season-long leagues, player ownership is exclusive within a league; recommendations must respect roster ownership, available waiver candidates, trade constraints, lineup locks and scoring rules. Other formats may differ.
- Share factual data and baseline projections across users, but personalize decisions using roster composition, opponent strength, standings, playoff horizon, risk tolerance and manager goals. Never manufacture differences merely to make recommendations look unique.
- Present a recommended action, credible alternatives, rationale, downside and uncertainty. A favored manager may prefer a higher-floor lineup; an underdog may prefer upside when the projected outcome distribution supports it. These are conditional strategies, not universal rules.
- Allow the user to challenge advice, change preferences, decline suggestions and explore hypothetical scenarios. No automatic roster changes in the MVP. Keep beginner explanations educational rather than prescriptive.
- Protect each manager's private strategy and conversations, including when multiple customers belong to the same league. Use only authorized league-visible data and never disclose another customer's private plans.
- Beta acceptance tests: identical football facts remain consistent across accounts; different roster/league/risk inputs produce justified contextual recommendations; unavailable players are not recommended as immediate additions; equivalent contexts may legitimately produce the same advice. Test whether users feel more informed, in control and engaged, alongside accuracy and retention.
- MVP scope: collect a simple risk preference, use available matchup and roster context, explain one alternative, and keep decisions manual. More advanced outcome distributions and opponent-aware simulations require validation and can follow later.

## MVP scope
- Mobile-friendly web app; private invite links and simple authentication.
- Import user-provided roster, league scoring, lineup slots, waiver candidates and opponent context. Add authorized platform integrations only when permitted.
- Maintain manager preferences (risk tolerance, goals) and league state.
- Provide legal start/sit recommendations, injury and bye checks, waiver shortlist, playoff schedule outlook and a prioritized action brief. Explain tradeoffs, source timestamps and uncertainty. Never fabricate player news or projections.
- Proactively send opt-in email alerts on material changes and a pre-game briefing; deduplicate alerts, respect quiet hours and offer unsubscribe.
- User makes all roster changes manually. No account credentials, automatic transactions, paid contests or guarantees of wins.
- Capture recommendation acceptance, feedback, activation, return visits and cost per active user.

## Architecture
FastAPI, Postgres, responsive web UI, Docker on a small VPS. Scheduled ingestion jobs fetch shared licensed player data once; a queue runs per-roster jobs only on relevant events or scheduled deadlines. One orchestrator with tools for roster validation, lineup optimization, waiver ranking and briefing; no need for four always-on LLMs. Deterministic league rules and ranking calculations precede LLM explanation. Persist agent state, timestamps, audit log, idempotency keys and per-user token caps. Protect roster and account data, allow deletion, and monitor failure rates. Test against known scenarios and manually review sample recommendations.

## Delivery target
Assume Sunday December 6, 2026 (Week 13), with December 13 as fallback. Target Saturday US time for private beta to avoid Sunday lineup deadlines. December 2: data rights and sample rosters, landing page, schema. December 3: roster input and deterministic lineup checks. December 4: AI briefs, scheduled jobs and email. December 5: QA, onboarding and 5–10 invited testers. December 6: monitor pilot; Week 14 expand if stable. Weeks 15–17: measure playoff usage. Estimate 25–40 founder engineering hours with coding agents, conditional on suitable data access; not a delivery guarantee.

## Cost model (USD, illustrative)
GPT-5.4 mini: $0.75/M input and $4.50/M output. At 6,000 input and 1,000 output tokens per run, $0.009/run. Three runs per user daily for 30 days: $0.81/user/month; 50 users $40.50, 100 users $81, 1,000 users $810. Excludes retries, interactive chat, extra reasoning tokens, search/tools and taxes. Infrastructure $10–25/month, email/monitoring $0–20, domain $10–20/year, coding agent incremental spend $0–100 (depends on existing subscriptions). Budget $75–150 for first month at 50 users, excluding labor, acquisition and data licensing. Commercial data pricing is unconfirmed and can dominate costs.

## Data gates
Sleeper official API is read-only and free for noncommercial use. A free startup beta is not necessarily noncommercial: obtain permission for intended use or use manual user-provided roster input. Obtain rights to current injury, schedule, projection and player data for the intended product. SportsDataIO commercial licenses are individually quoted. Do not scrape restricted sites or use undocumented write endpoints. If timely authorized data is unavailable, demo with explicitly labeled sample data rather than deliver unreliable live advice.

## Acquisition and validation
Do not rely on App Store discovery or SEO for a four-week test. Recruit directly through one friend's league, fantasy league commissioners, relevant Reddit/Discord communities subject to promotion rules, and small NFL fantasy creators. Offer free personalized playoff audits with opt-in, ask for feedback and referrals. Target 20–50 activated users by Week 14; initial Sunday target 5–10. Proposed success gates: 60% of onboarded users view a brief, 40% return next week, 30% report acting on a recommendation, and five users express concrete willingness to pay. These are hypotheses, not industry benchmarks. Test $5–10/month or a season pass after rights are resolved; do not collect payment until ready. Track qualitative errors and compare against simple baseline rankings. Use offseason for retrospective evaluation and 2027 preseason launch planning.

## Sources
- NFL Week 13: https://www.nfl.com/schedules/2026/by-week/week-13
- NFL Week 14: https://www.nfl.com/schedules/2026/by-week/week-14
- Sleeper API: https://docs.sleeper.com/
- SportsDataIO pricing: https://sportsdata.io/pricing
- OpenAI model pricing: https://developers.openai.com/api/docs/models/gpt-5.4-mini

## Product direction update — conversational NFL companion
This supersedes the earlier manager-only positioning. The primary UX is an interactive, context-aware chatbot, not an analytics dashboard. The agentic GM remains the underlying intelligence. Serve beginners as well as experienced managers; do not require fantasy knowledge to begin.

### Beginner journey
1. Ask about NFL familiarity, whether the user already has a fantasy team, and their goals. Explain PPR, roster slots, lineup locks, waivers and playoffs only when relevant.
2. If no team exists, guide the user toward an existing external fantasy league or an explicitly labeled practice roster; do not imply the companion hosts a league.
3. If a team exists, collect roster and scoring rules via manual entry/paste; confirm ambiguities. Use authorized imports later.
4. Give a prioritized next-action brief, explain why each action matters, and offer suggested follow-up questions. Adapt explanation depth as the user learns.
5. Maintain state across conversations and send opt-in reminders before relevant deadlines. The user executes changes externally.

### Conversational functional requirements
- General NFL Q&A: rules, terminology, player and team context, game explanations, and current news only when grounded in authorized, timestamped sources.
- Team-aware chat: start/sit comparisons, roster weaknesses, waiver candidates and playoff strategy; distinguish actual stats from predictions and uncertainty.
- Proactive suggested prompts, beginner explanations in plain language, and progressive disclosure of advanced metrics; avoid forcing dashboards or jargon.
- Persistent context for roster, league settings, learning stage, preferences and feedback. Let users correct and delete their information.
- Guided pathways: first lineup, waiver wire, playoff preparation, and later preseason draft preparation. For the December beta, prioritize the first lineup and playoff journey; full draft simulation is deferred.
- Show evidence and data freshness, admit missing data, and ask for missing league information instead of fabricating recommendations. No automatic roster changes.

### Data and prediction implementation
Evaluate nflverse/nflreadpy as primary historical and weekly statistical data source (https://nflreadpy.nflverse.com/ and https://nflreadr.nflverse.com/articles/nflverse_data_schedule.html). Verify actual 2026 dataset availability, schema, freshness and dataset-specific commercial rights before launch; do not assume injury or depth-chart coverage. Use rolling workload, recent scoring and opponent metrics for a transparent baseline; backtest with time-ordered splits against season and recent averages. Use a supplemental authorized news/injury source if required; show last verified timestamps and withhold stale availability advice. User-provided roster and league context remain necessary. Historical expected fantasy points are not future projections.

### Sunday beta revision
The first experience should be a chat screen with suggested actions, basic onboarding and one useful personalized playoff/lineup journey. General NFL educational Q&A can be supported with grounded knowledge; comprehensive live news, native apps, full draft tooling and multi-platform integrations are later scope. Earlier time/cost estimates are provisional and exclude additional interactive chat inference and any required news feed. Validate beginner activation (can they understand and complete their next action?) alongside return usage and recommendation quality. Recruit both rookies and existing managers; compare their needs rather than assume either segment pays.

## Consolidated commercial model — decision from discussion
The following supersedes earlier assumptions of unrestricted premium beta access and new VPS expenditure.

### Free companion vs Pro personal GM
- Free: accessible conversational NFL education, guided rookie journeys, historical statistics, general player comparisons and source-grounded news. Use a low-cost model with shared cached data. Allow general advice and limited personalized previews; apply transparent fair-use limits rather than promise unlimited inference.
- Pro: persistent roster/league context, personalized optimization, waiver and trade analysis, multi-week playoff strategy and proactive monitoring. Escalate to stronger models only when warranted. User approves and performs all changes externally. Do not promise real-time coverage until a timely feed is validated.
- Route requests by intent, context, computational complexity and entitlement. Use deterministic queries/calculations first, then a cheap model for explanation; escalate only for complex decisions. Show contextual, non-disruptive upgrade prompts with a useful free answer or preview. Never imply that paying guarantees winning.
- Beta: implement entitlement flags and metering; grant limited Pro trials to selected testers. Test willingness to pay with a clearly labeled non-binding price selection; defer billing until rights and reliability gates are met.

### Economics and market position
Season-long fantasy leagues can be free or prize-based; managers compete weekly using real NFL player performance. Existing businesses monetize through advertising/sponsorship, premium research subscriptions, league services and separate paid contests. Our initial business is a companion subscription, not a contest operator. Sell confidence and learning to rookies and time savings to experienced managers. The total fantasy sports industry is not the addressable subscription market. Competitor pricing, conversion and paid-user counts require independent verification before financial forecasts.
- Price hypotheses: $5–10/month during season or $39–59 season pass; test rather than assume. A $49 pass yields $4,900 gross at 100 customers, $49,000 at 1,000 and $490,000 at 10,000, before costs, taxes, refunds and fees. Seasonality matters; offseason draft prep and dynasty support are possible retention opportunities, not MVP commitments.
- Existing Hetzner server: $0 incremental hosting if capacity, isolation, backups and bandwidth suffice. Verify RAM, CPU, disk and concurrent request limits. Use existing PostgreSQL or isolated instance and Docker; avoid local model hosting initially.
- Initial AI budget $15–50/month for 20–50 testers is a spending target, not a measured forecast. Example assumptions: 50 active users, 5 free turns/day, 30 days, $0.003/turn = $22.50; 10 Pro users, 3 extra runs/day at $0.009/run = $8.10; combined $30.60 before retries, tools and other costs. Rates are illustrative blended costs, not verified current model quotes. Set a $100 total incremental beta spending ceiling excluding founder time and any separately approved data license; throttle gracefully if reached.
- Track free and paid inference cost, activation, conversion, retention and gross contribution per cohort. Shared ingestion, cached SQL results, bounded conversation summaries, per-user quotas and event-driven jobs are mandatory.

## Beta acquisition and credibility requirements
- Landing page hook: free fantasy playoff readiness check; secondary entry point: learn NFL fantasy from scratch. Do not claim superior prediction accuracy without evidence.
- Guest chat with abuse controls; request account only to save team or enable notifications. Invite links and shareable, privacy-safe reports with opt-in referral links. Do not disclose private roster or opponent information without consent.
- Recruit through friend's league, commissioners, small creators and relevant communities (Reddit, Discord, X), respecting community promotion rules. Ask for permission before posting promotional links. No assumption of SEO or app-store organic traction within days.
- Recruit 3–5 experienced fantasy managers for blind review of advice, plus beginners to test learning journeys. Initial target 5–10 testers, expand to 20–50 if stable. Stretch target 50 registered, 20 returning and 5 concrete willingness-to-pay signals. Measure active cohorts separately; these are hypotheses, not forecasts.
- Track onboarding completion, first useful answer, time to first value, repeat weekly use, upgrade prompt impressions/clicks, trial activation, cost, factual error rate and feedback. Collect minimal analytics; provide privacy notice, delete/export controls, notification consent and rate limits. Do not log sensitive chat text unnecessarily.
- Launch gates: current authorized data samples verified, timestamps displayed, no fabricated news, scoring/lineup constraints tested, stale injury status withheld, model spend cap tested, HTTPS/authentication and backup/restore verified, feedback and rollback path available. If gates fail, ship a labeled demo or delay live advice to Week 14.

## Beta product decision — chat-first, mobile-first, cross-platform

This section supersedes earlier generic frontend and onboarding proposals. Target December 6, 2026 for a mobile-friendly private web beta, subject to existing launch gates; December 13 remains the fallback. The product complements existing fantasy leagues rather than requiring users to move their league or abandon their current platform.

### Frontend and deployment
- Ionic UI with Capacitor as the native packaging path; use a single shared web frontend for responsive browser access and eventual iOS/Android builds. Ionic framework flavor (React, Angular or Vue) is not yet selected; prefer the founder’s existing familiarity and reusable code where appropriate.
- Launch the web build first over HTTPS on the existing Hetzner server. FastAPI, PostgreSQL and Docker remain the proposed backend stack. Validate server capacity before deployment.
- Make the web app installable as a PWA with a manifest and icons; verify install behavior on iOS Safari and Android Chrome. Do not cache private roster/chat responses in a shared service-worker cache. Native packaging, store submissions, native push and in-app purchases are deferred.
- The landing route is the working chatbot, not a marketing gate. Include a concise identity/value proposition, privacy information, free-text input and tappable suggested prompts: Analyze my fantasy team; Help me prepare for the playoffs; Catch me up on this NFL season; I’m new to fantasy football.
- Support mobile keyboard/safe-area behavior, accessible controls, readable streaming responses, upload progress, clear errors and retry. No forced installation or sign-in before first useful interaction; apply guest rate limits and spend caps.

### Conversational onboarding and roster portability
1. Open the shared link on a phone or desktop and start chatting immediately as a guest. Let intent determine the path; do not force a questionnaire.
2. Existing managers: select ESPN, Yahoo, Sleeper or Other, then upload a roster screenshot or paste roster text. Manual entry is a fallback. Explain that the original league remains on its existing platform.
3. Extract player names, positions and starter/bench status where visible; match to canonical player IDs and ask for confirmation of ambiguity. Never infer missing league rules, roster slots or waiver availability as facts. Warn against uploading credentials or unnecessary personal information; validate file size/type and minimize image retention.
4. Provide an immediate preliminary assessment (strengths, weaknesses, upcoming matchups and playoff considerations) using verified data. Aim for first useful value within 60 seconds under normal conditions; measure rather than promise. Clearly label unknowns and avoid claiming a playoff probability without sufficient league context.
5. Progressively gather scoring settings, league format, standings, opponent, available free agents and risk appetite only when relevant. Offer useful follow-up prompts. Account creation comes after first value, when the user chooses to save their team/chat or enable monitoring. Preserve guest context on sign-in without leaking it across accounts.
6. Return visits resume the user's team context and weekly guidance. Show contextual Pro previews for personalized optimization and proactive management; basic companion conversation remains available on the free tier. All lineup and roster changes are performed by the user on their existing platform.
7. Rookies without a roster: offer a short season catch-up (season developments from verified data, fantasy fundamentals, playoff timing and relevant decisions), then an explicitly labeled practice roster and guided start/sit exercises. Prepare them for 2027 without requiring a live league or implementing league hosting, draft infrastructure or payouts.

### Cross-platform integration roadmap
- No common roster database is assumed. Use a provider-neutral normalized league/roster schema with platform, external IDs, source, sync timestamp, scoring settings and user-confirmed overrides. Keep ingestion adapters separate from recommendation logic.
- Beta: screenshot/paste/manual import only; users refresh their roster when changes occur. Display last updated time and distinguish user-supplied context from provider-synced data.
- Later: evaluate Sleeper read-only access subject to written commercial permission, Yahoo official OAuth subject to applicable developer terms/access, and ESPN authorized integration options. Do not collect platform passwords, session cookies or depend on unofficial endpoints without appropriate authorization. Verify current API terms and capabilities before implementation.
- Long-term goal: become the primary decision-making interface while the existing platform remains the system of record. Hosting our own leagues is a separate future business/product decision, not a beta dependency.

### Beta acceptance and measurement
- Existing manager can arrive via a link, import and confirm a roster, receive useful source-grounded analysis, and optionally save it without leaving the mobile browser.
- A beginner can start a free conversation, complete a season catch-up and understand a practice lineup decision without registering or owning a fantasy team.
- Test iOS Safari and Android Chrome, guest-to-account continuity, malformed screenshots, ambiguous players, missing scoring rules, stale roster data, retry, rate limits and privacy boundaries. Measure import completion, correction rate, time to first useful answer, account conversion, repeat visits and cost per activated user.
- Prioritize guest chat, roster extraction/confirmation, a preliminary playoff audit and the beginner path for Sunday. PWA polish and authorized automatic integrations must not block the core web beta. No additional engineering cost or delivery estimate has been validated for these changes.

## Immediate next steps (proposed)
1. Verify nflverse 2026 dataset availability, licensing, actual refresh cadence and missing fields; identify an authorized injury/news supplement. Build a small ingestion spike and time-ordered backtest against simple baselines.
2. Check Hetzner capacity and select a lightweight stack; implement shared data cache, chat, request router and entitlements.
3. Build one end-to-end rookie journey and one playoff audit using manually supplied roster and league settings.
4. Recruit testers before launch, run quality review, and publish only when launch gates pass. Target Dec 6, 2026 US game day; Dec 13 fallback. Prior 25–40 hour estimate is provisional and should be rescoped for chat and routing.
5. Review weekly feedback, measured costs and payment intent; prioritize 2027 preseason roadmap accordingly.

## Open decisions and limitations
No live prototype, server inspection, current dataset download, backtest, commercial rights review or pricing experiment has been completed in this discussion. Proposed architecture, dates, costs and conversion goals require validation. Current news and last-minute injuries are unresolved dependencies. Competitor and market numbers discussed verbally are directional; do not use them as verified investment-grade market sizing. This document is the consolidated planning baseline, not evidence that the beta has launched.

## Brand naming — agreed shortlist
- **GameDay IQ** — game-day preparation, NFL knowledge and actionable intelligence; broad enough for the companion beyond fantasy.
- **HuddleIQ** — conversational football intelligence and a personal strategic sounding board.
- **SundayMind** — a distinctive football-oriented companion identity, with room for weekly preparation and strategy.

These are working candidates, not a final brand selection. Keep the project under its existing working title until a candidate is cleared. Prefer an identity that accommodates general NFL fandom, beginner education and the premium fantasy GM without suggesting official NFL affiliation. Before public launch, check relevant US trademarks and confusingly similar marks, existing apps and businesses, domain availability and social handles. No availability or trademark clearance has been verified; the shortlist order does not imply a final preference.

## Agreed UX principles — proactive, season-aware companion
- No human agent name or persona is required for the beta. Use the product brand and a friendly, knowledgeable, direct conversational voice. Avoid implied affiliation with or imitation of NFL personalities.
- The landing screen is the working chatbot: brand logo, brief greeting, four prominent tappable conversation starters, and a persistent free-text composer ("Ask me anything about football"). No separate marketing or registration gate, unnecessary menus, or empty-chat dead end.
- Initial December beta starters: **Analyze my fantasy team**, **Get me playoff-ready**, **Catch me up on the NFL**, and **Teach me fantasy football**. Each tap starts a meaningful conversation immediately; users may type their own question instead.
- Adapt suggested prompts to the NFL/fantasy calendar and user intent: preseason draft preparation and learning; regular-season lineup and waiver decisions; fantasy playoff preparation; offseason recap and next-season learning. Use verified calendar information and league-specific playoff rules where known.
- Returning users should receive context-aware greetings and next actions based on saved roster, prior conversation, current verified data and entitlement. Example: "I've reviewed your roster. There are two decisions worth discussing before Sunday." Only make such claims when a review has actually occurred; otherwise invite a review. Avoid showing private roster context before authentication.
- The agent initiates engagement through useful suggestions and relevant follow-up chips; gather information progressively and keep user decisions voluntary. Proactive personalized monitoring remains a Pro capability, with transparent free previews and opt-in notifications. Do not manufacture urgency or repeatedly interrupt with upgrade prompts.
- Beta acceptance: a guest can tap any starter or type freely and receive a useful grounded reply without signing in; each starter leads to its relevant journey, and returning authenticated users can resume context. Use a simple season-phase configuration for the initial release rather than an elaborate personalization engine. Track starter selection, first useful response, onboarding completion, and repeat engagement. Validate the 60-second first-value target rather than promising it.
## Frontend design system — mobile-first AI sports intelligence

### Agreed technology
- Ionic React + Capacitor: retain the existing cross-platform direction; Ionic owns page shell, navigation, scrolling, safe areas and mobile keyboard behavior. Web/PWA first; native packaging later.
- Tailwind CSS: utility styling, responsive layout and shared design tokens. shadcn/ui: selectively adopt editable React components for cards, buttons, badges, accordions and other in-chat UI. Both core projects are MIT licensed and free for commercial use, subject to retaining notices. Audit transitive dependencies and any separately licensed templates/assets. Sources: https://github.com/tailwindlabs/tailwindcss/blob/main/LICENSE and https://github.com/shadcn-ui/ui/blob/main/LICENSE.md.
- Use shared CSS variables across Ionic and shadcn; validate Tailwind reset/Preflight, Ionic Shadow DOM styling, overlays, focus, scroll and keyboard handling on mobile. Use Ionic overlays where possible; avoid competing modal systems. Confirm actual React/Vite versions before setup. No integration spike has yet been performed.
- Optional, not beta blockers: Lucide icons, Recharts for accessible charts, Motion for restrained animation, assistant-ui if it materially simplifies streaming chat. Validate licenses and compatibility before adding.

### Visual direction (agreed hybrid; detailed tokens pending)
- A sports analytics command center meets a modern conversational AI: geeky, credible, premium, approachable. Use GameDay IQ as a concept label only, pending brand clearance.
- Dark-first charcoal surfaces, restrained electric-lime accents, subtle field/grid motifs, readable sans-serif body text and tabular/monospace numbers. Use the agreed hybrid below; final design tokens remain subject to implementation testing. Avoid casino-like visuals, excessive neon, tiny text and unnecessary dashboards.
- Chat is the home screen: concise greeting, four one-tap starters (Analyze my fantasy team; Get me playoff-ready; Catch me up on the NFL; Teach me fantasy football), free-text composer and roster upload. No required registration before first value. Keep controls reachable with one hand; responsive on desktop as well.
- Returning users receive verified, context-aware suggested actions; do not fabricate monitoring or completed analysis. No named human persona.

### Rich conversational UI
- The chat stream supports typed components: roster import/confirmation, player comparison, start/sit recommendation, stat trend, roster audit, injury/freshness notice, follow-up chips and contextual Pro preview. Keep text fallback for each.
- Agent produces validated structured payloads (allowlisted component type, schema version, player IDs, metrics, source, as-of timestamp, uncertainty and supported actions); frontend renders trusted components. Never execute model-generated HTML, JS or arbitrary links. Resolve metrics from grounded backend data; distinguish observed stats, forecasts and illustrative data.
- Recommendations include rationale, alternatives, uncertainty and user-controlled next steps; never imply automatic lineup changes. Show premium previews without interrupting the basic free companion repeatedly.
- Progressive disclosure: concise summary first, expand details on demand. Do not make the user navigate a separate dashboard to obtain value.

### Beta implementation and acceptance
- Build reusable design tokens and chat primitives first: guest welcome, prompt chips, composer with upload, streaming/loading/error states, player confirmation and one comparison/roster assessment card. Use mock fixtures only in development, clearly labeled.
- Validate iOS Safari and Android Chrome, narrow screens, keyboard and safe areas, focus/contrast, screen reader labels, reduced motion, loading and retry, no horizontal overflow and guest-to-account continuity. Ensure charts have textual summaries and status is not conveyed by color alone.
- Track starter taps, import completion, first useful reply, card interactions and return visits without logging sensitive chat or roster content unnecessarily.
- Keep elaborate motion, full dashboards and native-only polish out of the December beta critical path. Refine the agreed hybrid theme during implementation; no compatibility testing or implementation has been completed yet.


## Agreed visual synthesis — implementation direction (December 2, 2026)

- Concept A — analytics terminal: adopt charcoal surfaces, restrained electric-lime highlights, subtle grid motifs, tabular/monospace statistics and a premium geeky sports-intelligence identity.
- Concept B — intelligent minimalist: adopt the uncluttered chat-first landing page, generous spacing, clear typography, one-tap starters and progressive disclosure. Keep newcomers comfortable.
- Concept C — game-day experience: adopt sports-native player cards, side-by-side comparisons, matchup context and readable trend charts within chat. Avoid a noisy gaming dashboard.
- Combine these into one coherent design system, not three themes. Ionic React + Capacitor, Tailwind and selectively adopted shadcn/ui remain the baseline; validate mobile compatibility and accessibility. Build the end-to-end guest roster analysis path before decorative polish.
- GameDay IQ is a working label, not a cleared trademark. No final mockup or integration test is implied.


## Implementation execution and living project history — agreed December 2, 2026

### Coding-agent operating mode
- Initial development model: GPT-6.2 Astra, Medium reasoning, Standard speed, subject to availability in the founder's coding-agent interface. Prioritize sound architecture and working software over exhaustive upfront planning. Escalate reasoning selectively; switch to Sol Medium if quota pressure warrants it. This is a development model choice, not the production inference model.
- Use the remaining included development allowance efficiently; do not enable paid overages, buy credits, provision paid services or use separately billed API keys without explicit founder authorization. Monitor available quota where exposed; do not assume API pricing ratios equal subscription quota consumption.
- Inspect the repository and existing implementation first. Work in small, coherent, tested increments, preserving existing work and recording checkpoints. Resolve routine reversible decisions autonomously; document assumptions and tradeoffs. Ask only when an essential dependency, permission, credential, irreversible action or consequential product decision genuinely requires the founder. Continue independent work around blockers.
- First milestone: a locally running, verified end-to-end mobile-first prototype, including the guest chat landing, suggested prompts, roster import/confirmation, roster assessment and beginner journey. Use clearly labeled deterministic fixtures or a local mock provider when authorized live data or credentials are unavailable; never represent mock data as live or claim an untested integration works. Follow the existing launch gates before deploying public/live advice.
- Install dependencies, configure local services, apply migrations, run lint/type checks, unit/integration tests and browser smoke tests where available. Start the application and exercise actual user flows on a mobile viewport; fix failures and rerun checks. Report exact commands, local URL, test results, remaining limitations and next steps. Do not stop at scaffolding or a plan, or declare success based only on a build. Preserve a resumable checkpoint if execution limits intervene.

### Repository documentation contract
- `README.md` is the canonical living project narrative and requirements baseline. Initialize it from this complete requirements document, preserving the inception story, product objectives, agreed requirements, commercial model, UX/design direction, technical architecture, launch gates, and unresolved questions. If a README already exists, merge rather than blindly overwrite useful content.
- Keep the README useful as the single entry point for a new developer or coding agent: current state, local setup and verification commands, architecture and key tradeoffs, scope, backlog, known blockers, and links to relevant implementation details. Maintain a dated chronological decision history: context, alternatives where meaningful, decision, rationale, impact and status. Capture substantive founder conversations and product changes in concise summaries; do not indiscriminately log transcripts, secrets, private roster data or credentials.
- Preserve superseded decisions as historical entries with references to their replacements; clearly distinguish current requirements from proposals and historical assumptions. Do not silently rewrite history. Update the README during each meaningful implementation milestone or decision, not only at release time.
- `VERSIONS.md` is the chronological implementation and release ledger. Start with an inception/baseline entry and an Unreleased section; record each meaningful milestone or tagged release with date, version or milestone identifier, completed features, fixes, architectural changes, migrations/configuration changes, verification evidence, limitations and next steps. Reference relevant commits where available. Distinguish unverified work from verified functionality and local builds from deployed releases. Use SemVer once releases are established; do not invent release tags or completed features.
- The two files serve different purposes: README explains why the product exists, what it does, why decisions were made and how to work on it; VERSIONS records what changed, when and with what evidence. Link them bidirectionally and keep them synchronized with the actual code. Update both before handing off a milestone or ending an implementation session. Keep documentation in version control and never commit secrets.
- Documentation acceptance: a fresh agent should be able to read the README to understand the project from inception to its current state, consult VERSIONS to reconstruct the implementation progression, then run and verify the current prototype without needing this original chat.

### Initial autonomous implementation instruction
Use this requirements document as the source of truth. Inspect the repository, initialize or reconcile README.md and VERSIONS.md, then autonomously implement the smallest coherent end-to-end MVP. Keep moving through implementation, testing and debugging until the prototype runs locally and its core user journeys have been exercised and verified. Make sensible reversible decisions without waiting for approval; document them and work around noncritical blockers. Do not spend money, expose secrets, use unauthorized data or deploy publicly without authorization. If a dependency is unavailable, use a clearly labeled local fallback and record the limitation. Keep both documentation files current and finish with the local URL, reproducible commands, test evidence, remaining blockers and next steps. If execution limits prevent completion, leave a working checkpoint and explicit resume instructions.

## December 2 product update

The founder selected **GameDayIQ — Your game. Your edge.** Retain the chat-first home, add system/light/dark appearance, and make roster and player statistics reachable directly. The application now stores observed NFL facts separately from private manager context. Source metadata and snapshot provenance are in [data/README.md](data/README.md).
