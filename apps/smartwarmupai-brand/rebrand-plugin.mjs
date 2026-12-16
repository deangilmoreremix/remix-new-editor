// Build-time rebrand of the vendored upstream dashboard. The sources in apps/warmbly-web are never edited;
// this plugin rewrites user-facing text as Vite reads them. See README.md for what is and is not touched.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const brand = JSON.parse(fs.readFileSync(path.join(here, "brand.json"), "utf8"));
const MARK = fs.readFileSync(path.join(here, "mark-path.txt"), "utf8").trim();
const NAME = brand.name;
const UP = brand.upstream.name;
const HELP = brand.paths.help.replace(/\/$/, "");
const word = new RegExp(`\\b${UP}\\b`, "g");

// Links to the original docs become the in-app Help site; its marketing site, hosted app and community become the Help home.
const docsUrl = /https?:\/\/docs\.warmbly\.com/g;
const serviceUrl = /https?:\/\/(?:www\.|app\.|dc\.)?warmbly\.com[^"'`\s)<>\\]*/g;

const LOGO_PATH = /<path d="M222\.805 644\.772[^"]*" fill="currentColor" \/>/;

/** The upstream plan prices are not shown. Paid plans keep their names and daily send limits; the price areas read "—"
 *  and "Billed outside the dashboard", because plans are bought outside the dashboard. */
const PRICE_COPY = {
  "/lib/plans.ts": [[/(priceMonthly|priceAnnual): [1-9][\d.]*/g, "$1: null"]],
  "/components/app/billing/PlanCard.tsx": [[">Custom</span>", ">—</span>"], ['"Sized to your volume"', '"Billed outside the dashboard"']],
  "/components/app/tour/PlanSlides.tsx": [[">Custom</span>", ">—</span>"], ["Yearly billing is 20% off.", "Pick monthly or yearly billing."], ['"Yearly billing is 20% off"', '"Monthly or yearly billing"']],
  "/components/app/billing/BillingIntervalToggle.tsx": [["−20%", ""]],
  // With billing off the header would show a "Self-hosted" badge; the demo shows no plan badge at all.
  "/components/layout/PlanPill.tsx": [["if (!access.billing) {", "if (!access.billing) { return null; }\n    if (false) {"]],
  "/components/layout/LockedSurface.tsx": [['"Custom pricing"', '"Upgrade your plan"']],
// No billing in the product: the pages, nav items and palette entries that lead to it are removed. The Billing pages
  // stay in the upstream source but nothing routes to them; their addresses go to a page that exists.
  "/router.tsx": [
    [/\n\s*dash\(settingsRoute, "billing\/\{-\$tab\}"[^\n]*/g, '\n    forward(settingsRoute, "billing/{-$tab}", "/app/settings/workspace"),'],
    [/\n\s*dash\(agencyRoute, "billing"[^\n]*/g, '\n    forward(agencyRoute, "billing", "/app/agency/clients"),'],
  ],
  "/components/layout/agency/AgencyNav.tsx": [[/\n\s*\{ to: "\/app\/agency\/billing"[^\n]*/g, ""]],
  "/components/shared/CommandPalette.tsx": [[/\n\s*\{ icon: CreditCardIcon, label: 'Billing'[^\n]*/g, ""], [/\n\s*\{ icon: WalletIcon, label: 'Add money'[^\n]*/g, ""]],
  "/app/app/settings/billing/OverviewTab.tsx": [['? "Custom"', '? "—"'], ['? "contact sales"', '? "billed outside the dashboard"']],
};
const hidePrices = (file, text) => {
  for (const [suffix, rules] of Object.entries(PRICE_COPY)) if (file.endsWith(suffix)) for (const [from, to] of rules) text = text.replaceAll(from, to);
  return text;
};

/** Demo data: present the workspace as the hosted product under the new name. */
function brandFixtures(text) {
  const json = JSON.parse(text.replace(/warmbly\.test/g, `${brand.slug}.test`));
  const walk = (n) => {
    if (Array.isArray(n)) return n.forEach(walk);
    if (n && typeof n === "object") {
      if ("self_hosted" in n) n.self_hosted = false;
      if ("billing_enabled" in n) n.billing_enabled = false; // the demo shows no billing, like the live backend
      for (const v of Object.values(n)) walk(v);
    }
  };
  walk(json);
  const cfg = json["GET /v1/auth/config"]?.b;
  if (cfg) cfg.billing_enabled = false; // plans are bought outside the dashboard: every feature is open and no billing screens show
  // No plan prices in the demo data.
  for (const p of json["GET /v1/plans"]?.b?.plans ?? []) { p.price = null; p.discounted_price = null; }
  const sub = json["GET /v1/subscription"]?.b;
  if (sub?.plan) { sub.plan.price = null; sub.plan.discounted_price = null; }
  // The hosted workspace lists no linked self-hosted instances.
  json["GET /v1/pool-link/instances"] = { s: 200, b: { data: [], plan: { tier: "paid", enrolled: 0, mailbox_limit: null, subscription_required: false } } };
  if (cfg) cfg.brand = { ...(cfg.brand ?? {}), name: NAME, website_url: "", website_label: "", support_email: "", terms_url: "", privacy_url: "" };
  return JSON.stringify(json);
}

export default function rebrand() {
  let outDir = "dist";
  return {
    name: "brand:rebrand",
    enforce: "pre",
    configResolved(c) { outDir = path.resolve(c.root, c.build.outDir); },
    transform(code, id) {
      const file = id.split("?")[0];
      if (!file.includes("/src/") || /\.test\.|node_modules|\/lib\/demo\/server\./.test(file)) return null;
      if (!/\.(tsx?|css|json)$/.test(file)) return null;
      let out = code;
      if (file.endsWith("/components/svg.tsx")) out = out.replace(LOGO_PATH, `<path fillRule="evenodd" clipRule="evenodd" d="${MARK}" fill="currentColor" />`);
      if (file.endsWith("/lib/demo/fixtures.json")) out = brandFixtures(out);
      // SmartVideo default: dark until the viewer picks otherwise (their own saved choice still wins).
      if (file.endsWith("/lib/theme.ts")) out = out.replace('DEFAULT_THEME: Theme = "light"', 'DEFAULT_THEME: Theme = "dark"');
      out = hidePrices(file, out);
      out = out.replace(docsUrl, `${HELP}`).replace(serviceUrl, `${HELP}/`).replace(word, NAME);
      return out === code ? null : { code: out, map: null };
    },
    transformIndexHtml(html) {
      return html.replace(word, NAME).replace('t = localStorage.getItem("theme-default");', 't = localStorage.getItem("theme-default") || "dark";');
    },
    closeBundle() {
      // Icons and the web manifest.
      for (const f of fs.readdirSync(path.join(here, "icons"))) if (/\.(png|ico)$/.test(f) && fs.existsSync(outDir)) fs.copyFileSync(path.join(here, "icons", f), path.join(outDir, f));
      const mf = path.join(outDir, "site.webmanifest");
      if (fs.existsSync(mf)) fs.writeFileSync(mf, fs.readFileSync(mf, "utf8").replace(word, NAME));
    },
  };
}
