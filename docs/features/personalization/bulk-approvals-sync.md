---
name: Bulk approvals that follow your account
area: personalization
status: beta
added: 2026-12-11
pr: deangilmoreremix/OpenHiggsBolt#339
route: Personalization window > Find business > Bulk > Review personalization plans
code:
  - supabase/migrations/20261211000000_personalization_bulk_approvals.sql
  - netlify/functions/_personalization/app/api/personalization/bulk-approvals/route.ts
  - netlify/functions/_personalization/src/server/finderContinuity/bulkApprovals.ts
  - src/features/personalization/shared/personalization/bulkApprovalsSync.ts
  - src/features/personalization/shared/personalization/useBulkApprovals.ts
  - src/features/personalization/shared/personalization/ApprovalSyncStatus.tsx
  - src/features/personalization/shared/personalization/BulkDiscoveryPanel.tsx
tests:
  - supabase/tests/62_bulk_approvals_assertions.sql
  - src/features/personalization/shared/personalization/__tests__/bulkApprovalsSync.test.ts
  - src/features/personalization/shared/personalization/__tests__/bulkApprovalsPanel.test.tsx
---

## What it does
When you approve a business's plan in a bulk run, or swap one of its photos, that decision is saved to your account, not only to this browser. It appears on your other devices and in your other tabs. Each approval is saved with the video it was made for and a snapshot of what was approved: the photo for each slot, the logo, brand colors, the nearest bundled font, headline, call to action and the spoken variables.

## How conflicts are handled
Every save carries the version you last saw. If another device changed the same business in the meantime, your save is refused and nothing is overwritten. You see both versions and choose "Keep this device's" or "Use the other device's". Nothing is chosen for you and a refused save is never sent again on its own. If the other device removed the approval, a stale device does not bring it back.

## Offline and signed out
Changes are kept in this browser and sent when the connection returns (retried every 20 seconds, and when the browser reports it is online again). Signed out, approvals stay in this browser only and the panel says so. Approving selected businesses is one call for up to 100 businesses; each is checked on its own.

## An offline approval is sent as it was made
Each approval that is waiting to be sent keeps the campaign, the source video and the approved plan it was made with. If you approve a business for one video while offline, then open other results or pick another video before the connection returns, the approval is still sent for the first video with its own plan, never for the video that happens to be open at that moment. The plan kept with it follows the panel: if you swap a photo, the plan saved with that change is the one that shows the new photo, not the one from just before the swap (a pending approval made for a different campaign or video keeps the plan it was made with). This waiting copy is removed once the server accepts the approval. An approval made before this existed has none saved and is sent with what is open, as before.

## Depends on
The `personalization_bulk_approvals` migration, and a signed-in account. No AI credits. Approvals are only ever readable by their owner (row security plus service-role-only functions).

## How to test
Approve two businesses on one device, open the same account on another: both show "Approved". Approve a different plan on the second device, then change the first from its old copy: a conflict appears and neither version is lost.

Status: built, unit-tested, and the SQL checked on a local Postgres (26 assertions). Applied to the live database on 2026-12-11 (RLS on, no direct grants to the browser roles, three functions callable by the service role only). Not run in a browser with two real sessions.
