import { describe, expect, test, beforeAll } from "bun:test";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";

// bun test host/apply.test.ts  (from apps/agentsdr)
// Runs the host patcher on a copy of the vendored files, so an upstream update that moves an anchor fails HERE, in review,
// not in the Docker build. Also pins what the patches must achieve.
const APP = join(import.meta.dir, "..");
const FILES = [
  "src/lib/auth/server.ts", "src/lib/auth/setup.ts", "next.config.ts", "src/components/linkedin/HostedAuth.tsx", "src/components/theme/ThemeProvider.tsx", "src/app/layout.tsx", "src/lib/crm/http.ts", "src/lib/support.ts",
  "src/components/settings/MeetingsSettings.tsx", "src/lib/crm/send.ts", "src/lib/meetings/calendarSync.ts", "src/lib/meetings/connections.ts", "src/lib/meetings/rules.ts", "src/lib/meetings/fathomSync.ts", "src/lib/meetings/logLinks.ts", "src/lib/meetings/recordings.ts", "src/components/crm/CrmMeetingsClient.tsx",
  "src/lib/meetings/schema.ts", "src/lib/meetings/matching.ts", "src/lib/meetings/notes.ts", "src/lib/crm/calendar.ts", "src/lib/crm/calendar.server.ts", "src/lib/crm/meetingAnswer.ts", "src/lib/calls/groups.server.ts", "src/lib/crm/tasks.ts", "src/lib/crm/finishedClose.ts", "src/lib/meetings/log.ts",
  "extensions/whatsapp-recorder/src/origins.ts", "extensions/whatsapp-recorder/src/background.ts", "extensions/whatsapp-recorder/static/manifest.json",
];
const run = (root: string, ...args: string[]) => {
  const p = Bun.spawnSync(["bun", join(APP, "host/apply.mjs"), `--root=${root}`, ...args], { stdout: "pipe", stderr: "pipe" });
  return { code: p.exitCode, out: p.stdout.toString() + p.stderr.toString() };
};
const read = (root: string, f: string) => readFileSync(join(root, f), "utf8");

let root: string;
beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), "agentsdr-host-"));
  for (const f of FILES) { mkdirSync(join(root, dirname(f)), { recursive: true }); cpSync(join(APP, f), join(root, f)); }
});

describe("host/apply.mjs on the vendored upstream files", () => {
  test("no patch marker occurs in pristine upstream (it is how an applied patch is recognised)", () => {
    for (const marker of ['from "./clerkSso"', "enabled: false,", "const googleConfigured = false;", "clerkSso(),", "single sign-on creates every account", "frame-ancestors", "Framed in SmartVideo the wizard", "allFrames: true", '"/request-password-reset"']) {
      for (const f of FILES) expect(readFileSync(join(APP, f), "utf8").includes(marker), `${marker} in ${f}`).toBe(false);
    }
  });
  test("pristine upstream fails --check (login is open until the patch is applied)", () => {
    expect(run(root, "--check").code).toBe(1);
  });
  test("a dry run changes nothing", () => {
    const before = read(root, "src/lib/auth/server.ts");
    expect(run(root).out).toMatch(/dry run: \d+ change/);
    expect(read(root, "src/lib/auth/server.ts")).toBe(before);
  });
  test("--apply patches every anchor and --check then passes", () => {
    const a = run(root, "--apply");
    expect(a.code, a.out).toBe(0);
    expect(run(root, "--check").code).toBe(0);
  });
  test("it is idempotent: applying again changes nothing", () => {
    expect(run(root, "--apply").out).toMatch(/applied 0 change/);
  });
  test("a send is checked before its meeting is touched, and a failed event is read again", () => {
    const send = read(root, "src/lib/crm/send.ts");
    expect(send.indexOf("checkOnly: true")).toBeGreaterThan(0);
    expect(send.indexOf("checkOnly: true")).toBeLessThan(send.indexOf("await performDraftMeetingAction("));
    expect(read(root, "src/lib/meetings/calendarSync.ts")).toContain("syncToken: failedEvents ?");
    expect(read(root, "src/components/settings/MeetingsSettings.tsx")).toContain('window.open(connect, "_blank")');
  });
  test("a hand unlink sticks, a departed owner's copy is taken over, stale notes and unclear bookings are held", () => {
    expect(read(root, "src/lib/meetings/logLinks.ts")).toContain('reviewState: "unlinked"');
    expect(read(root, "src/lib/meetings/matching.ts")).toContain("!sibling.syncing");
    expect(read(root, "src/lib/meetings/notes.ts")).toContain("written for another lead");
    expect(read(root, "src/lib/crm/calendar.server.ts")).toContain('uncertain ? { uncertain: true } : {}');
    expect(readFileSync(join(APP, "beam/post-setup.sql"), "utf8")).toContain("'unlinked'");
  });
  test("former members are not synced, a re-accepted meeting reopens, failed recordings and stuck notes are retried", async () => {
    const connections = read(root, "src/lib/meetings/connections.ts");
    expect(connections.match(/stillMember\)/g)?.length).toBe(3);
    expect(read(root, "src/lib/meetings/fathomSync.ts")).toContain("await requeueInterruptedNotes();");
    const { calendarEventDecision } = await import(join(root, "src/lib/meetings/rules.ts"));
    const at = new Date("2026-01-01T10:00:00Z");
    const meeting = { id: "m1", provider: "google_calendar", calendarEventId: "e1", status: "cancelled", answer: null, outcome: null, startAt: at, endAt: at };
    expect(calendarEventDecision({ id: "e1", live: true, startAt: at, endAt: at }, [meeting]).action).toBe("reopen");
  });
  test("a Fathom-made meeting can be moved, and an unlink sticks", () => {
    expect(read(root, "src/lib/meetings/logLinks.ts")).toContain("await dropRecordingMeeting(meeting)");
    expect(read(root, "src/lib/meetings/recordings.ts")).toContain("// unlinked by hand");
  });
  test("the login is really off and SSO is the only way in", () => {
    const server = read(root, "src/lib/auth/server.ts");
    expect(server).toContain("emailAndPassword: {\n    enabled: false,");
    expect(server).toContain("const googleConfigured = false;");
    expect(server).toContain("clerkSso(),");
    for (const path of ["/request-password-reset", "/reset-password", "/send-verification-email", "/verify-email"]) expect(server).toContain(`"${path}"`);
    expect(server).toMatch(/disabledPaths: \["\/token"/);
    expect(read(root, "src/lib/auth/setup.ts")).toContain("return false;");
    expect(read(root, "next.config.ts")).toContain("frame-ancestors https://smartvid.app");
  });
  test("the SmartVideo origins are injected into the embed check, and the placeholder is gone", () => {
    const check = read(root, "src/lib/auth/embedCheck.ts");
    expect(check).toContain('"https://smartvid.app"');
    expect(check).not.toContain("__SMARTVIDEO_ORIGINS__");
  });
  test("the recorder extension knows this app and runs in frames", () => {
    const m = JSON.parse(read(root, "extensions/whatsapp-recorder/static/manifest.json"));
    const bridge = m.content_scripts.find((c: { js: string[] }) => c.js.includes("bridge.js"));
    expect(m.host_permissions).toContain("https://agentsdr.smartvid.app/*");
    expect(bridge.matches).toContain("https://agentsdr.smartvid.app/*");
    expect(bridge.all_frames).toBe(true);
    expect(read(root, "extensions/whatsapp-recorder/src/background.ts")).toContain("allFrames: true");
    expect(read(root, "extensions/whatsapp-recorder/src/origins.ts")).toContain("https://agentsdr.smartvid.app");
  });
  test("connecting LinkedIn / WhatsApp opens in a new tab when framed", () => {
    expect(read(root, "src/components/linkedin/HostedAuth.tsx")).toContain('window.open(data.url as string, "_blank")');
    expect(read(root, "src/components/theme/ThemeProvider.tsx")).toContain('DEFAULT_PREFERENCE: ThemePreference = "dark"');
  });
  test("an anchor that no longer matches fails loudly instead of leaving a login open", () => {
    const broken = mkdtempSync(join(tmpdir(), "agentsdr-host-broken-"));
    for (const f of FILES) { mkdirSync(join(broken, dirname(f)), { recursive: true }); cpSync(join(APP, f), join(broken, f)); }
    const p = join(broken, "src/lib/auth/server.ts");
    writeFileSync(p, readFileSync(p, "utf8").replace("emailAndPassword: {\n    enabled: true,", "emailAndPassword: {\n    // moved\n    enabled: true,"));
    const r = run(broken, "--apply");
    expect(r.code).toBe(1);
    expect(r.out).toContain("anchor matched 0 times");
  });
});
