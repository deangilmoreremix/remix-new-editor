// supabase/functions/outreach-alerts
//
// Delivers Video Outreach alerts ("Mike Ross watched your video", "… clicked your booking button") by email
// (Resend, the same setup as lead-capture) and Slack (an incoming webhook the owner pasted in). The database
// trigger public._on_outreach_event queues each alert in outreach_alert_queue and calls this function; a cron
// job calls it again every 10 minutes for retries. Each row is claimed before sending and email/Slack are
// recorded separately (logic.ts), so overlapping runs and retries never send the same alert twice.
//
// It takes no input: it only sends what is already queued, using the service role. Anyone calling it can at
// most make queued alerts go out sooner, so it runs without a JWT (verify_jwt = false).
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { deliverRow, type Deps } from "./logic.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY") ?? "";
const EMAIL_FROM = Deno.env.get("OUTREACH_ALERT_FROM") ?? Deno.env.get("LEAD_EMAIL_FROM") ?? "";
const APP_URL = Deno.env.get("APP_URL") ?? "https://smartvid.app";
const BATCH = 20;
const TIMEOUT_MS = 8000;

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

async function post(url: string, init: RequestInit) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try { return await fetch(url, { ...init, signal: ctrl.signal }); } finally { clearTimeout(t); }
}

Deno.serve(async () => {
  if (!SUPABASE_URL || !SERVICE_KEY) return new Response(JSON.stringify({ error: "not configured" }), { status: 500 });
  const db = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });
  // Pending rows, plus rows a crashed run left in 'sending' (claim_outreach_alert takes those back after 15 minutes).
  const staleBefore = new Date(Date.now() - 15 * 60 * 1000).toISOString();
  const { data: rows, error } = await db.from("outreach_alert_queue")
    .select("id, clerk_user_id, title, summary, attempts, email_sent_at, slack_sent_at, slack_attempted_at")
    .or(`status.eq.pending,and(status.eq.sending,claimed_at.lt.${staleBefore})`)
    .order("created_at").limit(BATCH);
  if (error) return new Response(JSON.stringify({ error: error.message }), { status: 500 });
  const link = `${APP_URL}/#/outreach`;
  const deps: Deps = {
    claim: async (id) => {
      const { data, error: e } = await db.rpc("claim_outreach_alert", { p_id: id });
      return !e && Array.isArray(data) && data.length ? data[0] : null;
    },
    update: async (id, patch) => {
      const { error: e } = await db.from("outreach_alert_queue").update(patch).eq("id", id);
      if (e) throw new Error(`queue write failed: ${e.message}`);
    },
    emailConfigured: !!(RESEND_API_KEY && EMAIL_FROM),
    sendEmail: (to, r, idempotencyKey) => post("https://api.resend.com/emails", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${RESEND_API_KEY}`, "Idempotency-Key": idempotencyKey },
      body: JSON.stringify({
        from: EMAIL_FROM, to: [to], subject: r.title,
        text: `${r.summary}\n\nSee who watched: ${link}`,
        html: `<p>${esc(r.summary)}</p><p><a href="${esc(link)}">See who watched in SmartVideo</a></p>`,
      }),
    }),
    sendSlack: (webhook, r) => post(webhook, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: `*${r.title}*\n${r.summary}\n<${link}|See who watched>` }),
    }),
    now: () => new Date().toISOString(),
  };
  let sent = 0;
  for (const r of rows ?? []) {
    const { data: prefs } = await db.from("outreach_alert_settings").select("enabled, email, slack_webhook").eq("clerk_user_id", r.clerk_user_id).maybeSingle();
    // A failed queue write stops this row only; it stays claimed and is retried after the 15-minute lease, and the
    // channels already recorded as sent are not sent again.
    try { if ((await deliverRow(r, prefs, deps)) === "sent") sent += 1; }
    catch (e) { console.error("[outreach-alerts] row", r.id, String(e)); }
  }
  return new Response(JSON.stringify({ processed: rows?.length ?? 0, sent }), { headers: { "Content-Type": "application/json" } });
});
