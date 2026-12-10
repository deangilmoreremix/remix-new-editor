# Notifications: architecture, setup and limits

One system raises, stores and presents every notification. It extends what already existed (the `owner_notifications` table,
Web Push, owner e-mail, quiet hours, the Realtime bell) instead of adding a second pipeline. No paid service and no AI credits
are involved: delivery uses browser APIs, Supabase and the existing Netlify functions.

## How an event becomes a notification

```
app code ── notify({ type, category, title, message, url, priority, dedupe }) ──► src/lib/notifications/bus.js
  │                                                                              │
  │  presents it on THIS device                                                  │  records it for every device
  │  visible tab : toast + sound + vibration (one tab only)                      │  RPC emit_notification  (signed-in owner only)
  │  hidden tab  : native notification (if allowed)                              │  offline: queued in IndexedDB, replayed later
  ▼                                                                              ▼
notification center (bell)  ◄── Supabase Realtime ◄── owner_notifications ──► trigger ──► push-dispatch ──► Web Push / e-mail
```

* **Server-observed events** (video views, leads, retarget alerts, scheduled-post results, landing-page leads) are written by
  database triggers through `_notify()`; they pass through the same table, so they appear in the same center and push the same way.
* **Browser events** call `notify()` from `src/lib/notifications/index.js` (a safe no-op before the app shell starts it).
* `persist: false` keeps an event to the current tab (e.g. the settings "test notification").
* Progress: an event with `progress` updates one toast instead of stacking; only the final state is recorded.

## Browser APIs and what each one does here

| API | Use | Fallback |
|---|---|---|
| Notifications | native alert while the tab is in the background (`bus.js`) | in-app toast / center |
| Push + Service Worker | closed-browser alerts through `public/sw.js` (`push`, `notificationclick`, `notificationclose`) | in-app only |
| Badging | unread count on the installed app icon (`badge.js`) | `(n)` title prefix |
| Broadcast Channel | read/unread/prefs sync and "one tab shows it" (`crossTab.js`) | each tab acts alone |
| Permissions | permission state and change detection (`permission.js`) | `Notification.permission` |
| Background Sync | wakes an open tab to replay the offline queue (`sw.js` `sync`) | replay on reconnect / focus |
| Periodic Background Sync | optional count refresh for installed apps | refresh on focus |
| IndexedDB (`idb-keyval`) | offline queue of read/archive/delete and unsent events (`offlineQueue.js`); each change is one atomic update, so changes queued together, mid-replay or from another tab are never overwritten | changes wait in memory only until reload |
| Page Visibility | toast when visible, native when hidden | treat as visible |
| Web Audio | generated tones, no audio files (`sound.js`) | silent |
| Vibration | patterns by kind (`vibrate.js`) | silent |
| Supabase Realtime | live inserts to the bell (already used) | 3-minute polling |

Server-Sent Events and WebSockets were audited: the app uses SSE only for AI streaming and a `ws` server only in the separate
`backend/` app. Supabase Realtime already covers live notifications, so no new SSE/WebSocket server was added.

## Setup

1. Apply `supabase/migrations/20261202090000_notifications_core.sql` (additive and safe to re-run). Until it is applied the app
   still works: toasts, sounds and the center list show existing alerts; recording new generic events, archive, delete and
   per-category counts begin when it is applied.
2. No new environment variables. Push still needs the existing `VAPID_*`, `VITE_VAPID_PUBLIC_KEY` and `PUSH_DISPATCH_SECRET`
   (see `docs/push-notifications.md`).
3. Redeploy so the new `/sw.js` (and its `Cache-Control: no-cache` header from `netlify.toml`) reaches browsers.

## Data model (extends `owner_notifications`)

New columns: `category`, `priority` (low/normal/high/urgent), `resource_type`, `resource_id`, `action_url` (same-site relative
links only; the table refuses anything else), `archived_at`, `expires_at`. The `type` check is now a format rule, so a new event
type needs no migration. `retarget_preferences` gains `enabled_categories` and `dnd_until`. `notification_delivery_log` records
what the server did per channel. Retention: `prune_owner_notifications()` removes expired rows, archived rows after 30 days and
read rows after 90 days; unread rows are kept. (It is not scheduled yet: call it from the daily job when you want retention on.)

Security: the browser can only call `emit_notification` (owner = the signed-in account, never a parameter, 60 events a minute),
read its own rows, and change `read_at` / `archived_at`; the server emitter `emit_notification_for` and the delivery log are
service-role only. Public landing pages cannot create notifications; their leads go through the existing validated paths.

## Hot prospects: engagement scores (`20261209100000_prospect_engagement_scores.sql`)

Database triggers on `video_events` (published videos) and `landing_page_events` (landing pages) score each **prospect**: a person
with a personal link (`c:<contact>` for videos, `p:<contact>` for landing pages) or, without one, an anonymous viewer code
(`v:<hash>`). A prospect earns points **once per milestone per video or page**: view, play, 50% watched, 90% watched or finished,
re-watch, a click (a pricing button counts as `pricing`), a return visit, a lead form. Repeats, retries and refreshes earn nothing
(the primary key of `prospect_engagement_awards` is what enforces this). Point values reuse the owner's Retarget rule weights
(`retarget_rules.weights`, see `_rule_weights`); `view` (2) and `play` (5) are new keys with defaults.

The first time a prospect's total reaches `retarget_preferences.hot_prospect_threshold` (default 100, allowed 20 to 1000, set in
Notifications > Preferences > "Hot-prospect score") one alert of type `hot_prospect_reached`, category `hot_prospects`, priority
`high` is created through `emit_notification_for` (so category switches, in-app off and Do Not Disturb apply, and push/e-mail follow
the owner's push/e-mail settings). It is deduplicated per prospect (`hotp:<prospect key>`) and **never contains a name, address or
link**: it only says that someone reached the score and points the owner to Retarget. `prospect_engagement` (score, `hot_at`) is
readable by its owner; the award log and the writers are not exposed to the browser. Scores keep counting after the alert, but the
alert is never repeated. If the threshold is lowered later, a prospect who is already above it is alerted on their next new milestone.

Limits: an anonymous viewer code is per video, so two anonymous visits cannot be tied to one person; there is no backfill, so
only events after the migration is applied are scored; the hot-prospect alert has no on/off box of its own (turn the **Hot prospect**
category off in the notification center); a Leads-tab view of the server score and an hourly digest are not built.

## Device settings vs account settings

* **This device** (bell → Settings): toasts, desktop notifications, badge, sound (volume, silent mode, per category), vibration,
  high-priority-only, test notification. Stored in `localStorage`.
* **Account** (alert types, push, e-mail, quiet hours, digest, Do Not Disturb): `retarget_preferences`, enforced by the server.
  Do Not Disturb pauses push AND e-mail (live pushes, queued e-mails, and the recovery sweep); nothing raised during it is sent
  later, and alerts still appear in the center. A "While you were away" summary that quiet hours had already deferred is kept and
  sent after Do Not Disturb ends.

## Limits (read before promising anything to users)

* A **closed browser** receives only server-observed events and server-sent push. A job that runs in a tab (a render, a
  generation polled by the page) can notify only while that tab is alive; it cannot notify after the tab is closed.
* **iPhone / iPad** web push works only for the site added to the Home Screen (iOS 16.4+). The center explains this.
* **Background Sync / Periodic Sync** are Chromium features and not guaranteed to run; the app also syncs on focus and reconnect.
* **Push `sent` means the push service accepted the message**, not that a person saw it. The delivery log says exactly that.
* Real delivery to a browser, iOS Home Screen push and Safari/Firefox behaviour are NOT covered by automated tests: they need a
  real device (see `docs/SETUP_CHECKLIST.md`, section 5).
* Push text can appear on a lock screen. It contains an alert title and summary, never keys or tokens. Alerts that name a
  prospect (Video Outreach) still put that name in the summary; a "hide details on lock screen" option is not built yet.
* Studio / export / personalization events are added in a follow-up (they call `notify()` from the shared choke points).
