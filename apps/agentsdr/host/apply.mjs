#!/usr/bin/env bun
// Makes the vendored app sign in through SmartVideo only. Host layer, not upstream (see host/README.md).
//
//   bun host/apply.mjs            dry run: reports what would change, writes nothing
//   bun host/apply.mjs --apply    patches the tree IN PLACE (run it on a build copy, e.g. in Dockerfile.beam)
//   bun host/apply.mjs --check    exits 1 unless the tree is fully patched
//   --only=extension              just the recorder-extension patches (the call-worker image builds the extension on its own)
//
// Every edit is anchored to exact upstream text and must match exactly once: if upstream changes and an anchor is
// missing, this fails the build instead of quietly leaving a login open.
import { readFileSync, writeFileSync, mkdirSync, readdirSync, statSync, existsSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const root = process.argv.find((a) => a.startsWith("--root="))?.slice(7) ?? process.cwd();
const apply = process.argv.includes("--apply");
const check = process.argv.includes("--check");
const { frameAncestors, appOrigins } = JSON.parse(readFileSync(join(HERE, "hosts.json"), "utf8"));
const only = process.argv.find((a) => a.startsWith("--only="))?.slice(7); // undefined = everything
const wanted = (group) => !only || only === group;

/** [file, anchor (exact upstream text), replacement, marker proving it is applied, group] */
const PATCHES = [
  ["src/lib/auth/server.ts", 'import { jwt, organization } from "better-auth/plugins";', 'import { jwt, organization } from "better-auth/plugins";\nimport { clerkSso } from "./clerkSso";', 'from "./clerkSso"', "auth"],
  // No email + password: no sign-in, sign-up, verification or password reset endpoints.
  ["src/lib/auth/server.ts", "  emailAndPassword: {\n    enabled: true,", "  emailAndPassword: {\n    enabled: false,", "  emailAndPassword: {\n    enabled: false,", "auth"],
  // No Google either: it would be a second way in that skips SmartVideo.
  ["src/lib/auth/server.ts", "const googleConfigured = Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);", "const googleConfigured = false; // SmartVideo single sign-on is the only way in", "const googleConfigured = false;", "auth"],
  // No password reset or email verification either: with passwords off they only send (or log) links nobody should be able to trigger.
  ["src/lib/auth/server.ts", 'disabledPaths: ["/token"],', 'disabledPaths: ["/token", "/request-password-reset", "/reset-password", "/send-verification-email", "/verify-email"],', '"/request-password-reset"', "auth"],
  ["src/lib/auth/server.ts", "  plugins: [\n    organization({", "  plugins: [\n    clerkSso(),\n    organization({", "    clerkSso(),", "auth"],
  // First-run setup lets whoever arrives first create the admin of an empty instance: closed.
  ["src/lib/auth/setup.ts", "  const [anyUser] = await db.select({ id: users.id }).from(users).limit(1);\n  return !anyUser;", "  return false; // SmartVideo single sign-on creates every account; nobody can claim an empty instance", "SmartVideo single sign-on creates every account", "auth"],
  // Behind the SmartVideo proxy the pod sees the Beam hostname as its URL, so a browser's own Origin (this app's public address) would never match
  // and every CRM save (approve a reply, change a stage, knowledge, sequences) would be refused. The app's own public origin is accepted too.
  ["src/lib/crm/http.ts", "  if (origin === requestOrigin || origin === forwardedOrigin) return;", "  if (origin === requestOrigin || origin === forwardedOrigin) return;\n  if (origin === normalizeHttpOrigin(process.env.BETTER_AUTH_URL ?? null)) return; // SmartVideo: the app's public origin, seen from behind the proxy", "SmartVideo: the app's public origin, seen from behind the proxy", "auth"],
  // Only the SmartVideo sites may frame the app (clickjacking).
  ["next.config.ts", "  async redirects() {", `  async headers() {\n    return [{ source: "/:path*", headers: [{ key: "Content-Security-Policy", value: "frame-ancestors ${frameAncestors.join(" ")}" }] }];\n  },\n\n  async redirects() {`, "frame-ancestors", "auth"],

  // Dark by default (SmartVideo is dark; the app already ships the full palette). A person who picked light or system in Settings keeps it.
  ["src/components/theme/ThemeProvider.tsx", 'const DEFAULT_PREFERENCE: ThemePreference = "light";', 'const DEFAULT_PREFERENCE: ThemePreference = "dark"; // SmartVideo default', 'DEFAULT_PREFERENCE: ThemePreference = "dark"', "ui"],

  // SmartVideo look (dark only): palette + buttons per host site, picked by <html data-brand> from a cookie, set before first paint.
  ["src/app/layout.tsx", 'import "./globals.css";', 'import "./globals.css";\nimport "./host-brand.css";', 'import "./host-brand.css"', "ui"],
  ["src/components/theme/ThemeProvider.tsx", 'e.style.colorScheme=d?"dark":"light";}catch(_){}', 'e.style.colorScheme=d?"dark":"light";var b=document.cookie.match(/(?:^|; )agentsdr-brand=(remix|ohb)/);if(b)e.setAttribute("data-brand",b[1]);}catch(_){}', 'agentsdr-brand=(remix|ohb)', "ui"],
  // Tooltips on the menu and main buttons (overlay/src/components/help).
  ["src/app/layout.tsx", 'import "./globals.css";\n', 'import "./globals.css";\nimport { HelpTips } from "@/components/help/HelpTips";\n', "@/components/help/HelpTips", "ui"],
  ["src/app/layout.tsx", "              <PopUpFallbackRecovery />\n", "              <PopUpFallbackRecovery />\n              <HelpTips />\n", "<HelpTips />", "ui"],
  // Help → Documentation and every "how to connect" link open our rebranded help site, not upstream's.
  ["src/lib/support.ts", 'docs: "https://docs.agentsdr.ai",', 'docs: "https://smartvid.app/smartagentsdr-help",', "smartvid.app/smartagentsdr-help", "ui"],
  // ---- the SmartVideo-hosted setup: things that break when the app runs on its own address inside an iframe ----
  // Connecting LinkedIn / WhatsApp sends the whole window to Unipile's wizard, whose captcha and OAuth screens do not work in a frame:
  // open it in a new tab when framed, and only take over the (top) page if the browser blocks the tab.
  ["src/components/linkedin/HostedAuth.tsx", "  window.location.href = data.url as string;\n}", `  // Framed in SmartVideo the wizard cannot run inside the frame: open it in a new tab (it returns to the app there), else take over the page.
  if (window.parent !== window && window.open(data.url as string, "_blank")) {
    window.dispatchEvent(new Event("pageshow")); // clears the "redirecting" spinner, as coming back to the page would
    return;
  }
  try {
    (window.top ?? window).location.href = data.url as string;
  } catch {
    window.location.href = data.url as string;
  }
}`, "Framed in SmartVideo the wizard cannot run", "ui"],
  // The WhatsApp call recorder extension only knows app.agentsdr.ai: add this app's address, and inject its bridge into frames (the app is framed).
  ["extensions/whatsapp-recorder/src/origins.ts", 'export const BUILT_IN_ORIGINS: readonly string[] = ["https://app.agentsdr.ai", "http://localhost:3000"];', `export const BUILT_IN_ORIGINS: readonly string[] = ["https://app.agentsdr.ai", "http://localhost:3000", ...${JSON.stringify(appOrigins)}];`, "...[\"https://", "extension"],
  ["extensions/whatsapp-recorder/src/background.ts", "        persistAcrossSessions: true,\n", "        allFrames: true, // the app runs inside the SmartVideo frame\n        persistAcrossSessions: true,\n", "allFrames: true, // the app runs inside", "extension"],
  ["extensions/whatsapp-recorder/src/background.ts", '.executeScript({ target: { tabId: tab.id }, files: ["bridge.js"] })', '.executeScript({ target: { tabId: tab.id, allFrames: true }, files: ["bridge.js"] })', "tabId: tab.id, allFrames: true", "extension"],
  // ---- upstream bugs found in review ----
  // Google's consent screen refuses to load in a frame: open the connect route in a new tab when framed, as the LinkedIn wizard does.
  ["src/components/settings/MeetingsSettings.tsx", '    window.location.href = "/api/integrations/google-calendar/connect";\n', `    const connect = "/api/integrations/google-calendar/connect";
    if (window.parent !== window && window.open(connect, "_blank")) return; // framed in SmartVideo: Google refuses frames
    try {
      (window.top ?? window).location.href = new URL(connect, window.location.origin).href;
    } catch {
      window.location.href = connect;
    }
`, "framed in SmartVideo: Google refuses frames", "fix"],
  // A send books, moves or cancels its meeting BEFORE it checks who may be written to. Run every check first, in a transaction that is
  // always rolled back, so a refused send leaves the calendar alone.
  ["src/lib/crm/send.ts", "  bccEmails?: string[];\n}): Promise<PreparedSend |", "  bccEmails?: string[];\n  /** SmartVideo: only check; the meeting is not made yet, so its link is not required. */\n  checkOnly?: boolean;\n}): Promise<PreparedSend |", "checkOnly?: boolean;", "fix"],
  ["src/lib/crm/send.ts", '    const meetingUrl = draft.meetingAction?.status === "done" ? draft.meetingAction.meetingUrl : null;\n', '    const meetingUrl = draft.meetingAction?.status === "done" ? draft.meetingAction.meetingUrl : input.checkOnly && draft.meetingAction ? "https://meeting.invalid" : null;\n', '"https://meeting.invalid"', "fix"],
  ["src/lib/crm/send.ts", "  const meeting = await performDraftMeetingAction(input.draftId, input.revision);\n", `  const checked = new Error("checked: roll back");
  await withCrmTransaction(async (tx) => {
    await prepareSend(tx, { ...input, checkOnly: true });
    throw checked;
  }).catch((error) => {
    if (error !== checked) throw error;
  });
  const meeting = await performDraftMeetingAction(input.draftId, input.revision);
`, 'new Error("checked: roll back")', "fix"],
  // Keeping Google's new sync token after an event failed would skip that event for good: keep the old one, so the next run reads it again.
  ["src/lib/meetings/calendarSync.ts", "syncToken: response.data.nextSyncToken ?? syncToken, fullSyncAt };", "syncToken: failedEvents ? (connection.syncState.syncToken ?? null) : (response.data.nextSyncToken ?? syncToken), fullSyncAt };", "syncToken: failedEvents ?", "fix"],
  // A Google call that never answers would hold this connection's sync forever.
  ["src/lib/meetings/calendarSync.ts", ": { timeMin: new Date(now.getTime() - INITIAL_SYNC_DAYS * 86_400_000).toISOString() }),\n        });", ": { timeMin: new Date(now.getTime() - INITIAL_SYNC_DAYS * 86_400_000).toISOString() }),\n        }, { timeout: 30_000 });", "}, { timeout: 30_000 });", "fix"],
  // Someone removed from the organization keeps their connection row: nothing may read their calendar or recordings into it any more.
  ["src/lib/meetings/connections.ts", 'export type MemberConnection = typeof memberConnections.$inferSelect;\n', `export type MemberConnection = typeof memberConnections.$inferSelect;
const stillMember = sql\`exists (select 1 from \${members} where \${members.userId} = \${memberConnections.userId} and \${members.organizationId} = \${memberConnections.organizationId})\`;
`, "const stillMember = sql", "fix"],
  ["src/lib/meetings/connections.ts", 'import { and, asc, eq, inArray } from "drizzle-orm";', 'import { and, asc, eq, inArray, sql } from "drizzle-orm";', "inArray, sql }", "fix"],
  ["src/lib/meetings/connections.ts", "select().from(memberConnections).where(eq(memberConnections.id, connectionId)).limit(1);\n  return row ?? null;\n}\n\n/**\n * The person disconnects", "select().from(memberConnections).where(and(eq(memberConnections.id, connectionId), stillMember)).limit(1);\n  return row ?? null;\n}\n\n/**\n * The person disconnects", "connectionId), stillMember)", "fix"],
  ["src/lib/meetings/connections.ts", '.where(and(inOrg(memberConnections), eq(memberConnections.provider, provider), eq(memberConnections.status, "active")))\n', '.where(and(inOrg(memberConnections), eq(memberConnections.provider, provider), eq(memberConnections.status, "active"), stillMember))\n', '"active"), stillMember))\n    .orderBy(asc(memberConnections.createdAt))', "fix"],
  ["src/lib/meetings/connections.ts", '.where(and(eq(memberConnections.provider, provider), eq(memberConnections.status, "active")))\n    .orderBy(asc(memberConnections.organizationId)', '.where(and(eq(memberConnections.provider, provider), eq(memberConnections.status, "active"), stillMember))\n    .orderBy(asc(memberConnections.organizationId)', '"active"), stillMember))\n    .orderBy(asc(memberConnections.organizationId)', "fix"],
  // A guest who declines and then accepts again: the meeting the calendar cancelled (nobody answered it) is booked again.
  ["src/lib/meetings/rules.ts", '    if (linked.status === "cancelled") return { action: "none", reason: "That meeting was cancelled" };\n', '    if (linked.status === "cancelled" && !linked.answer && linked.outcome === null && linked.startAt.getTime() === event.startAt.getTime()) return { action: "reopen", meetingId: linked.id }; // accepted again\n    if (linked.status === "cancelled") return { action: "none", reason: "That meeting was cancelled" };\n', "// accepted again", "fix"],
  // A recording that failed must be asked for again: do not move the "synced up to" mark past it.
  ["src/lib/meetings/fathomSync.ts", "      if (!cursor) {\n        await markConnectionSynced(", "      if (!cursor) {\n        if (failed) {\n          const message = `${failed} Fathom recording(s) could not be applied; they are tried again on the next sync`;\n          await noteConnectionSyncFailure(connection.id, message);\n          return { connectionId, ok: false, mode, recordings, error: message };\n        }\n        await requeueInterruptedNotes();\n        await markConnectionSynced(", "they are tried again on the next sync", "fix"],
  // Notes are written from an in-memory queue: a restart leaves rows "pending" for ever. Queue them again (the queue skips ones it holds).
  ["src/lib/meetings/fathomSync.ts", "/** Connections syncing right now in this process", `async function requeueInterruptedNotes(): Promise<void> {
  for (const recording of await recordingsNeedingNotes(500, "pending")) await requestRecordingNotes(recording.id);
}

/** Connections syncing right now in this process`, "async function requeueInterruptedNotes", "fix"],
  ["src/lib/meetings/fathomSync.ts", 'import { processRecording, upsertRecording } from "./recordings";\n', 'import { processRecording, upsertRecording } from "./recordings";\nimport { recordingsNeedingNotes, requestRecordingNotes } from "./notes";\n', 'recordingsNeedingNotes, requestRecordingNotes } from "./notes"', "fix"],
  // A meeting made from a Fathom recording is a guess about the lead, not a booking: it can be moved or taken off.
  ["src/lib/meetings/logLinks.ts", "/** POST /api/meetings/log/:id/link → the entry as it now reads. */", `/** Removes the meeting made from a recording and takes its recordings off the lead. Returns the recording's id. Cal.com bookings stay. */
async function dropRecordingMeeting(meeting: MeetingRow): Promise<string> {
  if (meeting.provider !== "fathom" || !meeting.recordingId) throw new CrmConflictError("A booking stays on the lead it was booked by");
  if (meeting.outcome) throw new CrmConflictError("Whether they showed up is already answered for this meeting, so it stays on its lead");
  const others = await db.select({ id: callRecordings.id }).from(callRecordings)
    .where(and(inOrg(callRecordings), eq(callRecordings.crmMeetingId, meeting.id)));
  for (const id of new Set([meeting.recordingId, ...others.map((row) => row.id)])) await unlinkRecording(id);
  await db.delete(crmMeetings).where(and(inOrg(crmMeetings), eq(crmMeetings.id, meeting.id)));
  return meeting.recordingId;
}

/** POST /api/meetings/log/:id/link → the entry as it now reads. */`, "async function dropRecordingMeeting", "fix"],
  ["src/lib/meetings/logLinks.ts", '    throw new CrmConflictError("A booking stays on the lead it was booked by");\n  }\n  const record = await recordFor(request, actor.actorRef);\n', `    if (meeting.provider !== "fathom") throw new CrmConflictError("A booking stays on the lead it was booked by");
    const target = await recordFor(request, actor.actorRef);
    if (target.id === meeting.crmRecordId) return current;
    const recordingId = await dropRecordingMeeting(meeting);
    await linkRecordingToRecord(recordingId, target.id, null);
    await queueNotesForLink([recordingId], target.id);
    const [made] = await db.select({ id: crmMeetings.id }).from(crmMeetings)
      .where(and(inOrg(crmMeetings), eq(crmMeetings.recordingId, recordingId), eq(crmMeetings.crmRecordId, target.id))).limit(1);
    return getMeetingLogEntry(made ? { kind: "mt", id: made.id } : { kind: "rec", id: recordingId });
  }
  const record = await recordFor(request, actor.actorRef);
`, "const recordingId = await dropRecordingMeeting(meeting);", "fix"],
  ["src/lib/meetings/logLinks.ts", '  if (ref.kind === "mt") throw new CrmConflictError("A booking stays on the lead it was booked by");\n', `  if (ref.kind === "mt") {
    const [meeting] = await db.select().from(crmMeetings).where(and(inOrg(crmMeetings), eq(crmMeetings.id, ref.id))).limit(1);
    if (!meeting) throw new CrmNotFoundError("Meeting", \`mt:\${ref.id}\`);
    return getMeetingLogEntry({ kind: "rec", id: await dropRecordingMeeting(meeting) });
  }
`, 'id: await dropRecordingMeeting(meeting) });', "fix"],
  // Unlink has to stick: the next Fathom sync must not match the same person again. The lead's history (append-only)
  // already says the call was once linked, so "has that event, has no lead" means a person took it off.
  ["src/lib/meetings/recordings.ts", "  const external = new Set(recording.externalEmails);\n  await fillMissingPersonNames(", `  if (!recording.personId && !recording.crmRecordId) {
    const [unlinked] = await db.select({ id: crmEvents.id }).from(crmEvents)
      .where(and(inOrg(crmEvents), eq(crmEvents.eventType, CALL_RECORDED_EVENT), sql\`\${crmEvents.toData}->>'recordingId' = \${recording.id}\`))
      .limit(1);
    if (unlinked) {
      await markProcessed(recording.id);
      return "unmatched"; // unlinked by hand
    }
  }

  const external = new Set(recording.externalEmails);
  await fillMissingPersonNames(`, "// unlinked by hand", "fix"],
  // Moving or unlinking such a meeting changes the entry's id (mt: ↔ rec:): the list and panel follow it.
  ["src/components/crm/CrmMeetingsClient.tsx", `  const updateEntry = useCallback((entry: MeetingLogEntry) => {
    setEntries((list) => (list ? replaceEntry(list, entry) : list));
    setPanelEntry((current) => (current?.id === entry.id ? entry : current));
  }, []);
`, `  const updateEntry = useCallback((entry: MeetingLogEntry, from: string = entry.id) => {
    setEntries((list) => (list ? replaceEntry(list.map((item) => (item.id === from ? { ...item, id: entry.id } : item)), entry) : list));
    setPanelEntry((current) => (current?.id === from ? entry : current));
    if (from !== entry.id && readOpenId() === from) {
      setOpenId(entry.id);
      writeOpenId(entry.id, false);
    }
  }, []);
`, "from: string = entry.id", "fix"],
  ["src/components/crm/CrmMeetingsClient.tsx", "      updateEntry(next);\n      if (!before)", "      updateEntry(next, entry.id);\n      if (!before)", "updateEntry(next, entry.id);", "fix"],
  ["src/components/crm/CrmMeetingsClient.tsx", "      updateEntry(await unlinkLogEntry(entry.id));\n", "      updateEntry(await unlinkLogEntry(entry.id), entry.id);\n", "unlinkLogEntry(entry.id), entry.id)", "fix"],
  // A second round of review: meetings unlinked by hand, a departed owner's copy, notes for a changed lead, an unanswered Cal.com call.
  ["src/lib/meetings/schema.ts", "export type CalendarEventReviewState = ", "export type CalendarEventReviewState = \"unlinked\" | ", "\"unlinked\" | ", "fix"],
  ["src/lib/meetings/logLinks.ts", ".set({ personId: null, crmMeetingId: null, reviewState: \"pending\", updatedAt: new Date() })", ".set({ personId: null, crmMeetingId: null, reviewState: \"unlinked\", updatedAt: new Date() })", "reviewState: \"unlinked\"", "fix"],
  ["src/lib/meetings/matching.ts", "  const personId = event.personId ?? (await matchPersonForEmails(event.externalEmails));\n", "  // Someone took this meeting off its lead: it stays off, on every calendar it is on, until a person links it again.\n  if (!options.recordId && !event.crmMeetingId && event.reviewState !== \"added\") {\n    const [unlinked] = await db.select({ id: calendarEvents.id }).from(calendarEvents).where(and(inOrg(calendarEvents), eq(calendarEvents.reviewState, \"unlinked\"), or(\n      eq(calendarEvents.googleEventId, event.googleEventId),\n      event.icalUid ? and(eq(calendarEvents.icalUid, event.icalUid), eq(calendarEvents.startAt, event.startAt)) : undefined,\n    ))).limit(1);\n    if (unlinked) {\n      if (event.reviewState !== \"unlinked\") await updateEvent(event.id, { reviewState: \"unlinked\" });\n      return \"pending\";\n    }\n  }\n\n  const personId = event.personId ?? (await matchPersonForEmails(event.externalEmails));\n", "it stays off, on every calendar", "fix"],
  ["src/lib/meetings/matching.ts", "      .select({ crmMeetingId: calendarEvents.crmMeetingId })\n      .from(calendarEvents)\n", "      .select({\n        crmMeetingId: calendarEvents.crmMeetingId,\n        syncing: sql<boolean>`exists (select 1 from member_connections c join members m on m.user_id = c.user_id and m.organization_id = c.organization_id\n          where c.id = ${calendarEvents.connectionId} and c.status = 'active')`,\n      })\n      .from(calendarEvents)\n", "syncing: sql<boolean>", "fix"],
  ["src/lib/meetings/matching.ts", "    if (sibling?.crmMeetingId && !ownsMeeting) {\n", "    // The colleague whose copy ran this meeting no longer syncs (disconnected or removed): this copy takes it over.\n    if (sibling?.crmMeetingId && !ownsMeeting && !sibling.syncing) {\n      await tx.update(crmMeetings).set({ calendarEventId: event.id, updatedAt: new Date() })\n        .where(and(inOrg(crmMeetings), eq(crmMeetings.id, sibling.crmMeetingId)));\n      event.crmMeetingId = sibling.crmMeetingId;\n    }\n    if (sibling?.crmMeetingId && !ownsMeeting && sibling.syncing) {\n", "this copy takes it over", "fix"],
  ["src/lib/meetings/notes.ts", "const backgroundQueued = new Set<string>();\n", "const backgroundQueued = new Set<string>();\nconst backgroundAskedAgain = new Set<string>();\n", "const backgroundAskedAgain", "fix"],
  ["src/lib/meetings/notes.ts", "  if (meetingNotesPaused() || backgroundQueued.has(recordingId)) return false;\n", "  if (meetingNotesPaused()) return false;\n  if (backgroundQueued.has(recordingId)) {\n    backgroundAskedAgain.add(recordingId); // the lead may have changed while they are being written\n    return true;\n  }\n", "backgroundAskedAgain.add(recordingId)", "fix"],
  ["src/lib/meetings/notes.ts", "    .finally(() => {\n      backgroundQueued.delete(recordingId);\n    });\n", "    .finally(async () => {\n      backgroundQueued.delete(recordingId);\n      if (backgroundAskedAgain.delete(recordingId)) await runInOrganization(organizationId, () => requestRecordingNotes(recordingId)).catch(() => undefined);\n    });\n", "backgroundAskedAgain.delete(recordingId)", "fix"],
  ["src/lib/meetings/notes.ts", "  const plan = planApply(notes, request);\n", "  if (recording.aiNotesRecordId && recording.aiNotesRecordId !== recordId) throw new CrmConflictError(\"These notes were written for another lead. Rewrite them first\");\n  const plan = planApply(notes, request);\n", "written for another lead", "fix"],
  ["src/lib/crm/calendar.ts", "  status: \"pending\" | \"working\" | \"done\";\n", "  status: \"pending\" | \"working\" | \"done\";\n  /** Cal.com was asked and did not answer clearly: the change may or may not have happened. */\n  uncertain?: boolean;\n", "uncertain?: boolean;", "fix"],
  ["src/lib/crm/calendar.server.ts", "      body: { cancellationReason: \"Cancelled in the conversation\" },\n    });\n    if (!result.ok) throw new Error(calcomErrorMessage(result.status, result.body));\n", "      body: { cancellationReason: \"Cancelled in the conversation\" },\n    });\n    if (!result.ok) throw Object.assign(new Error(calcomErrorMessage(result.status, result.body)), { refused: result.status < 500 });\n", "{ refused: result.status < 500 });\n", "fix"],
  ["src/lib/crm/calendar.server.ts", "  if (!result.ok) throw new Error(calcomErrorMessage(result.status, result.body));\n  const booking = parseCalcomBooking(result.body);\n", "  if (!result.ok) throw Object.assign(new Error(calcomErrorMessage(result.status, result.body)), { refused: result.status < 500 }); // a clear no\n  const booking = parseCalcomBooking(result.body);\n", "// a clear no", "fix"],
  ["src/lib/crm/calendar.server.ts", "    if (action.status === \"working\" && action.claimedAt", "    if (action.uncertain) throw new CrmConflictError(\"Cal.com did not confirm the last try. Check Cal.com, then remove the meeting from this draft before sending\");\n    if (action.status === \"working\" && action.claimedAt", "did not confirm the last try", "fix"],
  ["src/lib/crm/calendar.server.ts", "  let booking: CalcomBooking | null;\n  try {\n", "  let booking: CalcomBooking | null;\n  let asked = false;\n  try {\n", "let asked = false;", "fix"],
  ["src/lib/crm/calendar.server.ts", "    booking = await callCalcom(access, action, {\n", "    asked = true;\n    booking = await callCalcom(access, action, {\n", "asked = true;", "fix"],
  ["src/lib/crm/calendar.server.ts", "    await release(\"pending\");\n    const reason = error instanceof Error ? error.message : String(error);\n", "    const uncertain = asked && !(error as { refused?: boolean }).refused;\n    await release(\"pending\", uncertain ? { uncertain: true } : {});\n    const reason = error instanceof Error ? error.message : String(error);\n    if (uncertain) throw new CrmConflictError(`${describeMeetingAction(action)} may or may not have happened on Cal.com, so nothing was sent. ${reason}. Check Cal.com, then remove the meeting from the draft.`);\n", "may or may not have happened on Cal.com", "fix"],
  ["src/lib/meetings/notes.ts", "export async function recordingsNeedingNotes(limit: number) {", "export async function recordingsNeedingNotes(limit: number, only?: \"pending\") {", "only?: \"pending\"", "fix"],
  ["src/lib/meetings/notes.ts", "      sql`${callRecordings.aiNotesStatus} is distinct from 'ready'`,\n    ))\n", "      sql`${callRecordings.aiNotesStatus} is distinct from 'ready'`,\n      only ? sql`${callRecordings.aiNotesStatus} = ${only}` : undefined, // filtered before the limit\n    ))\n", "// filtered before the limit", "fix"],
  ["src/lib/meetings/logLinks.ts", "    if (wantsNotesAfterLink(row, recordId)) await requestRecordingNotes(row.id);\n", "    if (row.aiNotesRecordId && row.aiNotesRecordId !== recordId) {\n      // Written for another lead: removed, so nothing is filled in from them while (or if never) they are rewritten.\n      await db.update(callRecordings).set({ aiNotes: null, aiNotesStatus: null, aiNotesRecordId: null }).where(and(inOrg(callRecordings), eq(callRecordings.id, row.id)));\n    }\n    if (wantsNotesAfterLink(row, recordId)) await requestRecordingNotes(row.id);\n", "Written for another lead: removed", "fix"],
  ["src/lib/crm/meetingAnswer.ts", "    const notes = readStoredNotes(recording.aiNotes);\n", "    const notes = recording.aiNotesStatus === \"ready\" && (!recording.aiNotesRecordId || recording.aiNotesRecordId === recordId) ? readStoredNotes(recording.aiNotes) : null; // this lead's only\n", "// this lead's only", "fix"],
  ["src/lib/meetings/schema.ts", "  fathomBackfilledAt?: string | null;\n", "  fathomBackfilledAt?: string | null;\n  /** A run that stopped at the page limit: where the next one carries on, with the same query. */\n  pageToken?: string;\n  pageTimeMin?: string;\n  pageFailed?: boolean;\n", "pageTimeMin?: string;", "fix"],
  ["src/lib/meetings/calendarSync.ts", "  let pageToken: string | undefined;\n  let events = 0;\n  let failedEvents = 0;\n", "  let pageToken: string | undefined = connection.syncState.pageToken; // carries on a capped run\n  let timeMin = connection.syncState.pageTimeMin ?? new Date(now.getTime() - INITIAL_SYNC_DAYS * 86_400_000).toISOString();\n  let events = 0;\n  let failedEvents = connection.syncState.pageFailed ? 1 : 0;\n", "// carries on a capped run", "fix"],
  ["src/lib/meetings/calendarSync.ts", ": { timeMin: new Date(now.getTime() - INITIAL_SYNC_DAYS * 86_400_000).toISOString() }),", ": { timeMin }),", ": { timeMin }),", "fix"],
  ["src/lib/meetings/calendarSync.ts", "        if (googleErrorStatus(error) === 410 && !restarted) {", "        if ((googleErrorStatus(error) === 410 || (googleErrorStatus(error) === 400 && connection.syncState.pageToken)) && !restarted) {", "&& connection.syncState.pageToken))", "fix"],
  ["src/lib/meetings/calendarSync.ts", "          pageToken = undefined;\n          page = -1;\n", "          pageToken = undefined;\n          timeMin = new Date(now.getTime() - INITIAL_SYNC_DAYS * 86_400_000).toISOString();\n          failedEvents = 0;\n          page = -1;\n", "          failedEvents = 0;\n          page = -1;", "fix"],
  ["src/lib/meetings/calendarSync.ts", "    // Paged as far as one run may; the next run carries on (a first sync of a busy calendar).\n", "    // Paged as far as one run may; the next run carries on (a first sync of a busy calendar).\n    await markConnectionSynced(connection.id, { calendarId, syncToken, fullSyncAt, pageToken, pageTimeMin: timeMin, pageFailed: failedEvents > 0 });\n", "pageTimeMin: timeMin, pageFailed", "fix"],
  ["src/lib/calls/groups.server.ts", "    if (job.kind === \"create\") {\n      const groupJid = (await providerChatIdIsFree(tx, done.groupJid, group.id)) ? done.groupJid : null;\n", "    if (job.kind === \"create\") {\n      const groupJid = (await providerChatIdIsFree(tx, done.groupJid, group.id)) ? done.groupJid : null;\n      // A late success for a group already replaced or skipped: one live group per lead, so it stays failed.\n      const [replacement] = group.status !== \"failed\" ? [] : await tx\n        .select({ id: crmWhatsappGroups.id })\n        .from(crmWhatsappGroups)\n        .where(and(inOrg(crmWhatsappGroups), eq(crmWhatsappGroups.crmRecordId, group.crmRecordId), ne(crmWhatsappGroups.status, \"failed\")))\n        .limit(1);\n", "A late success for a group already replaced", "fix"],
  ["src/lib/calls/groups.server.ts", "          status: \"active\",\n          providerChatId: groupJid ?? group.providerChatId,\n          inviteCode: done.inviteCode ?? group.inviteCode,\n          error: groupJid ? ", "          status: replacement ? \"failed\" : \"active\",\n          providerChatId: groupJid ?? group.providerChatId,\n          inviteCode: done.inviteCode ?? group.inviteCode,\n          error: replacement ? \"Replaced, but WhatsApp did create this group: check WhatsApp for a duplicate\" : groupJid ? ", "status: replacement ? \"failed\"", "fix"],
  ["src/lib/crm/finishedClose.ts", "m.status = 'booked' and m.outcome is null and m.answer is null and m.start_at > ${at}::timestamptz)", "m.status = 'booked' and m.outcome is null and m.answer is null) -- upcoming, or waiting for a person's answer", "waiting for a person's answer", "fix"],
  ["src/lib/meetings/log.ts", "    null::uuid, 'none', array[]::uuid[], array[]::uuid[], ''\n  from crm_meetings m\n", "    null::uuid, 'none', array[]::uuid[], array[]::uuid[],\n    coalesce((select concat_ws(' ', mr.title, mr.invitees::text) from call_recordings mr where mr.organization_id = ${org} and mr.id = m.recording_id), '') -- searchable by title\n  from crm_meetings m\n", "-- searchable by title", "fix"],
  ["src/lib/crm/tasks.ts", "async function lockTask(tx: CrmTransaction, taskId: string) {\n", "async function lockTask(tx: CrmTransaction, taskId: string) {\n  // Lead first, then task: the order stage changes, closes and reassignment take, so they cannot deadlock.\n  const [owner] = await tx.select({ recordId: crmRecordTasks.crmRecordId }).from(crmRecordTasks)\n    .where(and(inOrg(crmRecordTasks), eq(crmRecordTasks.id, taskId))).limit(1);\n  if (owner) await lockCrmRecord(tx, owner.recordId);\n", "// Lead first, then task", "fix"],
];

/** Manifest patch: this app's origins get host access and the bridge, in every frame. [file, marker, group] */
const MANIFEST = "extensions/whatsapp-recorder/static/manifest.json";
const patchManifest = (text) => {
  const m = JSON.parse(text);
  const patterns = appOrigins.map((o) => `${o}/*`);
  for (const p of patterns) if (!m.host_permissions.includes(p)) m.host_permissions.push(p);
  const bridge = m.content_scripts.find((c) => c.js?.includes("bridge.js"));
  for (const p of patterns) if (!bridge.matches.includes(p)) bridge.matches.push(p);
  bridge.all_frames = true; // the app runs inside the SmartVideo frame
  return JSON.stringify(m, null, 2) + "\n";
};
const manifestOk = (text) => {
  const m = JSON.parse(text);
  const bridge = m.content_scripts.find((c) => c.js?.includes("bridge.js"));
  return appOrigins.every((o) => m.host_permissions.includes(`${o}/*`) && bridge.matches.includes(`${o}/*`)) && bridge.all_frames === true;
};

const walk = (dir) =>
  readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
const overlay = walk(join(HERE, "overlay")).map((abs) => ({ abs, rel: relative(join(HERE, "overlay"), abs).split(sep).join("/") }));
/** The overlay file as it must end up: the SmartVideo origins (hosts.json) replace their placeholder. */
const overlayText = (abs) => readFileSync(abs, "utf8").replace('"__SMARTVIDEO_ORIGINS__"', frameAncestors.map((o) => JSON.stringify(o)).join(", "));

const problems = [];
let changes = 0;
for (const [file, anchor, replacement, marker, group] of PATCHES) {
  if (!wanted(group)) continue;
  const path = join(root, file);
  if (!existsSync(path)) { problems.push(`missing file ${file}`); continue; }
  const text = readFileSync(path, "utf8");
  if (text.includes(marker)) continue; // already applied (each marker occurs only in the replacement, never in upstream)
  const n = text.split(anchor).length - 1;
  if (n !== 1) { problems.push(`${file}: anchor matched ${n} times (expected 1): ${JSON.stringify(anchor.slice(0, 70))}`); continue; }
  changes++;
  if (apply) writeFileSync(path, text.replace(anchor, () => replacement));
}
if (wanted("extension")) {
  const path = join(root, MANIFEST);
  if (!existsSync(path)) problems.push(`missing file ${MANIFEST}`);
  else {
    const text = readFileSync(path, "utf8");
    if (!manifestOk(text)) { changes++; if (apply) writeFileSync(path, patchManifest(text)); }
  }
}
for (const { abs, rel } of only ? [] : overlay) {
  const dest = join(root, rel);
  const want = overlayText(abs);
  if (existsSync(dest) && readFileSync(dest, "utf8") === want) continue;
  changes++;
  if (apply) { mkdirSync(dirname(dest), { recursive: true }); writeFileSync(dest, want); }
}

if (check || apply) {
  // Verify the result from the files themselves, not from what this script meant to do.
  for (const [file, , , marker, group] of PATCHES) {
    if (!wanted(group)) continue;
    const path = join(root, file);
    if (!existsSync(path) || !readFileSync(path, "utf8").includes(marker)) problems.push(`not applied: ${file} (${JSON.stringify(marker.slice(0, 50))})`);
  }
  if (wanted("extension") && existsSync(join(root, MANIFEST)) && !manifestOk(readFileSync(join(root, MANIFEST), "utf8"))) problems.push(`not applied: ${MANIFEST}`);
  for (const { rel } of only ? [] : overlay) {
    const dest = join(root, rel);
    const abs = join(HERE, "overlay", rel);
    if (!existsSync(dest) || readFileSync(dest, "utf8") !== overlayText(abs)) problems.push(`not applied: ${rel}`);
  }
  if (!only && readFileSync(join(root, "src/lib/auth/server.ts"), "utf8").includes("enabled: true,\n    requireEmailVerification")) problems.push("email + password is still enabled");
}

if (problems.length) {
  console.error(`sso host layer: ${problems.length} problem(s):\n- ${problems.join("\n- ")}`);
  process.exit(1);
}
console.log(check ? (only ? `host layer (${only}): ok` : "sso host layer: ok (login disabled, setup closed, SSO entry in place, extension and hosted-auth patched)") : `${apply ? "applied" : "dry run:"} ${changes} change(s)${apply ? "" : " (pass --apply to write)"}`);
