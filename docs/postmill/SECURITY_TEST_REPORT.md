# Security test report

> Written 2026-12-16 from the working trees. `remix-new-editor` HEAD `2fa5d8d8513e942d1ce16b63e30b8a0d06e1c0ab` (base `develop`), `OpenHiggsBolt` HEAD `b73133338bcc996636db47b12de9f19f0b207fae` (base `main`); later commits supersede these SHAs, use `git log`. Pinned upstream: `postmill-ai/postmill-app` `21505377e1fdb4560b26856d86c9ab19465953c4` (v1.6.0). This file is identical in both repositories; host-specific facts are in clearly labelled rows or sections. Statuses follow the ladder in `scripts/postmill-tracker-verify.mjs`; where nothing was run, the document says so.

**There has been no security audit, penetration test or dependency scan of the Postmill integration.** This file lists the controls that exist and what was actually exercised, so absence of evidence is visible. Test PM-35 (tenant, permissions, approvals, spend) is `not-started`.

## Controls built and unit-tested (2026-12-16, both repos)
| Control | Test | Result |
|---|---|---|
| Migration guard refuses dangerous Prisma commands and SQL touching other schemas (`checkCommand`, `checkMigrationSql`) | `services/postmill/db/test/guard.test.mjs` | 7 tests pass in each repo |
| Runtime DB role cannot read `public` or other app schemas, cannot create or drop tables | `docs/postmill/evidence/runtime-targeting.txt` (local throwaway Postgres, real Prisma client 6.5.0) | all listed checks recorded as passing; **not run against Supabase** |
| Handoff: signature, audience, expiry, TTL cap, entitlement, verified email | `postmill-session.test.js`, `broker.test.mjs` | pass (43 tests in the combined run of 5 files, each repo) |
| Customers not merged across apps; one app cannot mint another's identities | broker tests | pass |
| Openverse proxy: id validation, token never echoed, commercial-only default | `openverse-proxy.test.js` | pass (fake upstream) |
| Bulk row input: formula neutralization, safe media URLs, hex colour | `bulkVideoFactory.test.ts` | pass |
| NC media refused, ND flagged | `openverseMedia.test.ts` | pass |

## Observed on a locally patched backend (not repeated for this report)
0 social providers registered with the default empty allow-list; 29 Inngest functions, none of `post-publish-*`, `autopost-process`, `missing-post-finder`.

## Not tested / known weaknesses
- No handoff replay protection (no used-`jti` store); 60 s TTL only.
- No re-validation of Postmill's long-lived session against Clerk/entitlement; no revocation path.
- SDK, MCP server and agent tools were not audited for publishing or cross-tenant access.
- Next.js 16.4.2 pinned by upstream printed a build-time notice that it is affected by a known vulnerability; upgrading would diverge from the verbatim snapshot and is an owner decision.
- AGPL source-offer obligation for the patched service is unaddressed in any deployment (nothing is deployed).
- No rate limiting, tenancy tests, XSS/SSRF tests of Postmill itself. Upstream's SSRF guard was observed to refuse non-HTTPS/loopback OIDC endpoints during local testing only.
- Secrets handling for `POSTMILL_SSO_PRIVATE_KEY`, `SSO_SIGNING_SECRET`, client secret: no generation or rotation procedure; no secrets were created.
