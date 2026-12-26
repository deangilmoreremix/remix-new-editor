# SmartSales AI — Feature Inventory

Two layers: the **vendored application** (Décroche, upstream at `78d172b`), which is preserved as-is, and the
**SmartVideo integration** added by this branch. The numbered tracker with per-requirement status lives in
`docs/SMARTSALES_AI_REQUIREMENTS.md`.

Status legend: **Kept** = upstream behaviour preserved untouched; **Added** = new in this branch; **Host** = added by
the build-time host overlay in `apps/decroche/host/`.

## A. Vendored application (upstream Décroche)

### Company and onboarding

| ID | Feature | Where | Status |
|---|---|---|---|
| U01 | Website import: the onboarding reads the company's site | `src/Company/SiteReader.php`, `OnboardingController` | Kept |
| U02 | Offer-sheet extraction from the site (what the company sells, to whom) | `src/Agent/` (coach model writes it), `Company::$offer` | Kept |
| U03 | Scenario catalogue generation (14–18 company-specific call situations) | `src/Scenario/`, `SituationCatalogue` | Kept |
| U04 | Company profile: name, language, website, about, sectors | `src/Entity/Company.php` | Kept |
| U05 | Editable scorecard (2–8 criteria, defaults otherwise) | `Company::setScorecard`, `SettingsController` | Kept |
| U06 | Onboarding steps with resume, guarded per route | `src/Onboarding/`, `_steps.html.twig` | Kept |
| U07 | Join by invitation (tokenised, expiring) | `Invitation`, `/join/{token}`, `TeamController` | Kept |

### Scenarios and calls

| ID | Feature | Where | Status |
|---|---|---|---|
| U08 | Random "surprise" call written from a company situation | `CallController::new`, `src/Agent/Writer/` | Kept |
| U09 | Scenario library: write, edit, archive, reuse | `LibraryController`, `templates/library/` | Kept |
| U10 | Prepare a call from real material (e-mail thread, notes, CRM export) | `/prepare`, `prepare_call` MCP tool | Kept |
| U11 | Custom customer personas (name, role, tone, mood, goals) | `src/Model/Persona.php`, `PersonaSketch` | Kept |
| U12 | Hidden brief: budget, decision maker, real objection, what closes it | `src/Enum/BriefSection`, `Scenario::$brief` | Kept |
| U13 | Objectives judged one by one in the debrief | `ObjectiveVerdict`, `ObjectiveStatus` | Kept |
| U14 | Meeting types: cold call, discovery, renewal, complaint, price request… | `src/Enum/MeetingType.php`, `SituationFamily` | Kept |
| U15 | Difficulty levels, adapted to recent scores | `src/Enum/Difficulty.php`, `Progress/` | Kept |
| U16 | The persona's own workspace: calendar, orders, tickets, contracts, e-mails | `src/Model/Workspace.php`, `WorkspaceSource` | Kept |
| U17 | Persona tools with real lookups during the call (calendar booking, record quotes) | `src/Agent/Persona/`, `AgentToolsTest` | Kept |
| U18 | Conversation memory across calls with the same client | `Call::$lines`, replay, context in prompts | Kept |
| U19 | Live call: streaming replies, interruptions (barge-in), timer, text keypad fallback | `play/`, `call_controller.js`, `TurnStreamer` | Kept |
| U20 | Voice per persona: gender/age casting, cache, pruning after 30 days | `src/Voice/`, `app:prune-voices` | Kept |
| U21 | English and French UI, personas, coach and analysis | `translations/`, `src/Enum/Language.php` | Kept |

### Coaching and progress

| ID | Feature | Where | Status |
|---|---|---|---|
| U22 | AI coach: investigates the call (earlier calls, exact lines, persona actions) then grades it | `src/Agent/Coach/`, `src/Call/Coach/` | Kept |
| U23 | Score out of 100 on the company scorecard, per-criterion grades | `CoachReport`, `CriterionGrade` | Kept |
| U24 | Best and worst lines quoted verbatim with better alternatives | `QuotedLine`, `CoachReport` | Kept |
| U25 | Missed opportunities and the question that would have found them | `MissedSection` | Kept |
| U26 | Talk share, filler words, speaking pace | `src/Call/Speech/SpeechAnalyzer` | Kept |
| U27 | Replay from any seller line, and "train on this point" (a new call for the weakest criterion) | `/replay/{n}`, `Call::replay` | Kept |
| U28 | Progress: scores over time, per criterion, by situation, trend, next difficulty | `ProgressController`, `src/Progress/` | Kept |
| U29 | Missions: manager-set targets ("3 price-request calls ≥ 70 by Friday") | `Mission`, `TeamController` | Kept |
| U30 | Team board: per-seller difficulty, average, trend, weakest criterion | `templates/team/` | Kept |
| U31 | Roles: seller vs manager, manager-only routes | `MemberRole`, `security.yaml` | Kept |

### MCP (Claude / any MCP client)

| ID | Feature | Where | Status |
|---|---|---|---|
| U32 | Personal MCP key per member (hashed at rest, shown once) | `Member::newMcpKey`, `McpKeyAuthenticator` | Kept |
| U33 | `prepare_call` — turn an e-mail thread into a rehearsal of that meeting | `src/Mcp/Ask.php` | Kept |
| U34 | Signed call links (short-lived, limited uses, invalidated by a password change) | `CallLinks`, `login_link` firewall | Kept |
| U35 | Debrief as an MCP App, `my_progress`, `review_my_calls` | `DebriefApp`, `ProgressTools` | Kept |
| U36 | Manager tools: `coach_my_team`, `team`, `member_progress`, `give_mission`, `invite` | `TeamTools` | Kept |
| U37 | Company resources exposed to MCP: `offer`, `situations`, `scorecard` | `CompanyResources` | Kept |

### Platform and operations

| ID | Feature | Where | Status |
|---|---|---|---|
| U38 | Any OpenAI-compatible model provider (base URL, path, per-role model + reasoning) | `src/Ai/`, `config/packages/ai.yaml` | Kept |
| U39 | Streaming responses end to end (Caddy + PHP output buffering off) | `docker/php.ini`, `TurnStreamer` | Kept |
| U40 | Per-member rate limits: calls/hour, lines/minute | `src/Security/UsageLimits.php`, `rate_limiter.yaml` | Kept |
| U41 | Offline open voices (Pocket TTS) with edge-tts and browser fallbacks | `src/Voice/`, `docker/pocket-tts.sh` | Kept |
| U42 | Demo dataset with a manager, team and debriefed calls | `src/Demo/`, `app:install --demo` | Kept |
| U43 | Docker install: one container, port 7077, volume, healthcheck, migrations on boot | `Dockerfile`, `compose.yaml`, `docker/entrypoint.sh` | Kept |
| U44 | Test suite: unit + functional, scripted model and silent synthesiser fakes | `tests/` (76 files) | Kept |
| U45 | MCP endpoint with per-member auth, host allow-list | `McpKeyAuthenticator`, `MCP_ALLOWED_HOSTS` | Kept |
| U46 | Dark theme, responsive phone screen | `assets/styles/app.css` | Kept |

## B. SmartVideo integration (this branch)

| ID | Feature | Where | Status |
|---|---|---|---|
| S01 | Studio page `#/smartsales`, framed app, plain sign-in card, waking/retry/fullscreen | `src/components/SmartSalesPage.js` | Added |
| S02 | Clerk single sign-on: verified session + entitlement → 60-second signed handoff | `netlify/functions/smartsales-session.js` | Added |
| S03 | Host handshake: token verification, replay protection, automatic workspace provisioning | `apps/decroche/host/` | Host |
| S04 | Multi-tenancy: tenant per customer, isolated company/members/calls/library/progress | `apps/decroche/host/` + migration | Host |
| S05 | OpenAI platform provider defaults + customer BYOK with encrypted per-tenant storage | `apps/decroche/host/` | Host |
| S06 | Studio registered in routing, side menu, Apps hub, search, guide routes, recent apps | `src/lib/router.js`, `studioRoutes.js`, `AppsHub.js` | Added |
| S07 | Free for every signed-in SmartVideo customer: no purchase, no entitlement, no upgrade prompt; signed-out visitors get a plain sign-in card, discovery for everyone | `netlify/functions/smartsales-session.js` (no entitlement check) | Added |
| S08 | Sales academy: 22 original modules, 3 tracks, knowledge checks, persisted progress | `src/data/smartsales/lessons.js`, `SmartSalesAcademy.js` | Added |
| S09 | Industry practice library: 25 verticals, 12 objections, combined filters | `src/data/smartsales/industries.js`, `SmartSalesPracticeLibrary.js` | Added |
| S10 | Lead Finder contextual action "Practice Sales Call" | `src/components/LeadFinderStudio.js` | Added |
| S11 | Personalization "Practice Selling This Video" | personalization modal | Added |
| S12 | Approved pitch handoff into Video Outreach | `src/lib/smartsalesHandoff.js`, `OutreachStudio.js` | Added |
| S13 | Beam container + deploy script, state on a durable disk, health check | `Dockerfile.beam`, `scripts/deploy-smartsales-beam.sh` | Added |
| S14 | Documentation set (setup, deployment, features, tests, licensing, blockers, requirements) | `docs/SMARTSALES_AI_*.md` | Added |

## C. Prompt Phase 12 checklist → where it lives

Every item in the brief's "preserve all original features" checklist maps to an upstream feature above:

| Prompt item | Upstream ID |
|---|---|
| Company onboarding | U01–U06 |
| Website import | U01 |
| Offer discovery | U02 |
| Company profile creation | U04 |
| Scenario generation | U03, U08 |
| Custom customer personas | U11 |
| Cold call simulations | U14, U08 |
| Incoming customer inquiries | U14, U16 |
| Price objections | U12, U14 |
| Customer complaints | U14, U16 |
| Hidden customer information | U12 |
| Hidden budgets | U12 |
| Decision-maker discovery | U12 |
| Customer objectives | U13 |
| Customer records | U16 |
| Simulated calendars | U16, U17 |
| Simulated support tickets | U16 |
| Simulated contracts | U16 |
| Simulated emails | U10, U16 |
| Appointment simulations | U17 |
| Conversation memory | U18 |
| Live voice conversations | U19 |
| Streaming audio | U19, U39 |
| Interruptions | U19 |
| Text fallback | U19 |
| AI coaching | U22–U25 |
| Sales scorecards | U05, U23 |
| Conversation analysis | U22, U26 |
| Missed opportunities | U25 |
| Recommended questions | U25 |
| Personalized coaching | U22, U27 |
| Performance tracking | U28 |
| Team management | U29–U31 |
| Manager reporting | U30 |
| MCP integration | U32–U37 |
| Email-based practice scenarios | U10, U33 |
| Existing language support | U21 |
| Existing voice selection | U20 |
| Existing configuration features | U38, U40–U45 |
