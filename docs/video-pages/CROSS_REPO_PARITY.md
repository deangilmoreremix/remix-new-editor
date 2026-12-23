# Video Pages cross-repo parity (slice 1: logic library)

Source of truth: OpenHiggsBolt branch `claude/sleepy-carson-v83qg0`, HEAD `75b230723c2287f2ae1dedfdeef9c026d569322a` (range b500011b..75b23072).
Remix keeps its own architecture (Vite vanilla JS). Slice 1 adds only the framework-independent logic; no UI, server routes or migrations.

## Where it lives in remix

- `src/lib/landingPages/enhance/*` (46 OHB files + `sanitizePuck.js`, a port of OHB `templates.js` sanitizePuck, since remix `templates.js` is unchanged).
- `src/lib/landingPages/ids.js`, `src/lib/landingPages/puck/fontChoices.js`, `src/lib/bizintel/audit/selfAuditRules.js` (small pure helpers the logic imports).
- `campaign.js` carries a local `cell()` CSV helper (remix `csv.js` does not export it).
- Dependency added: `libphonenumber-js` (used by `enhance/factUtils.js` phone validation).
- Tests: 24 files under `src/lib/landingPages/__tests__/` (380 pass, 34 skipped; skipped tests need OHB Puck templates, see below).

## Per feature

| IDs | Area | Logic (slice 1) | Pending |
|---|---|---|---|
| VP-001..027 | Business profile, discovery, approval, saved profile, worker mapping | Ported: businessProfile, approvedView, savedProfile, workerProfile, factUtils, discoveryModes, profilePatch, applySiteProfile, profileImages, profileVideos. Tests pass. | Review UI, server discover route, scrapling worker |
| VP-046..056 | Brand, fonts, brand kits, logos, catalog/extra/contact sections, locations, testimonials | Ported: brand, brandFonts, brandKits, logos, catalogItems/Sections, extraSections, contactSections, locations, testimonials, offerWindow, profileBlocks. Brand/kit tests pass; section tests not ported (need OHB Puck designs) | UI, Puck designs in remix |
| VP-078/079 | Template match and recommend | Ported: templateMatch, templateRecommend. templateMatch partly tested | Remix has no `puck-starter` design set |
| VP-091..100 | Variants, experiments, analytics, campaign batches, drafts | Ported and tested: variants, experiments, analyticsModel, campaign, drafts, performance, interactive, cueModel, formRules, sales | Server persistence, UI |
| VP-105..113 | Publishing gate, quality, a11y, descriptions/headlines | Ported: publishing, qualityGate, a11yAudit, pageDescriptions, pageHeadlines, selfAuditRules. a11y tests pass | Their OHB tests need server/puck modules |
| VP-117 | Library, create-from, creation summary | Ported: library, createFrom, creationSummary | Tests need Puck config |
| VP-134 | Quality gate on shipped designs | Ported: qualityGate (design-wide regression test skipped) | Needs OHB designs |

## Not ported in slice 1

- `src/shared/profileBridge/*.ts`: depends on OHB host modules (`src/shared/personalization/*`, `@vo/lib/outreach/review/sharedProfile.js`), not pure. Pending a later slice with the personalization types.
- OHB tests dropped (import `puck/config.jsx`, `server/*`, or fail wholesale on missing Puck templates): enhanceLibrary, enhancePublishing, pageDescriptions, pageHeadlines, profileGate, catalogSections, contactSections, extraSections, logos, templateRecommend, creationSummary, conversionPath.
- Skipped (`it.skip`) inside kept files: tests that need `puck-starter` and OHB designs, or read OHB-only source files.
