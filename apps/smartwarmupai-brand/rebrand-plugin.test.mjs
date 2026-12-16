import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import rebrand from "./rebrand-plugin.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const src = path.join(here, "../warmbly-web/src");
const plugin = rebrand();
// Vite module ids use forward slashes on every platform; keep the native path only for reading the file.
const run = (rel) => { const f = path.join(src, rel); const id = f.split(path.sep).join("/"); return plugin.transform(fs.readFileSync(f, "utf8"), id)?.code ?? fs.readFileSync(f, "utf8"); };

test("the upstream plan prices are not in the dashboard plan catalog (the free plan's 0 stays)", () => {
  const out = run("lib/plans.ts");
  assert.ok(!/(priceMonthly|priceAnnual): [1-9]/.test(out));
  assert.match(out, /priceMonthly: 0,/);
});

test("the demo data carries no plan prices", () => {
  const json = JSON.parse(run("lib/demo/fixtures.json"));
  for (const p of json["GET /v1/plans"].b.plans) { assert.equal(p.price, null); assert.equal(p.discounted_price, null); }
  assert.equal(json["GET /v1/subscription"].b.plan.price, null);
});

test("price areas read as billed outside the dashboard, and the annual discount is not advertised", () => {
  assert.match(run("components/app/billing/PlanCard.tsx"), /Billed outside the dashboard/);
  assert.ok(!/−20%/.test(run("components/app/billing/BillingIntervalToggle.tsx")));
  assert.ok(!/20% off/.test(run("components/app/tour/PlanSlides.tsx")));
});

test("links to the original product's site go to the Help home, which exists", () => {
  const out = plugin.transform('const u = "https://warmbly.com/pricing";', path.join(src, "lib/x.ts").split(path.sep).join("/"))?.code ?? "";
  assert.ok(out.includes("/smartwarmupai-help/") && !out.includes("/about/"));
});

test("the demo shows no billing: billing is off in the config and the agency list, and no plan badge shows", () => {
  const json = JSON.parse(run("lib/demo/fixtures.json"));
  assert.equal(json["GET /v1/auth/config"].b.billing_enabled, false);
  const walk = (n) => { if (Array.isArray(n)) return n.forEach(walk); if (n && typeof n === "object") { assert.notEqual(n.billing_enabled, true); Object.values(n).forEach(walk); } };
  walk(json);
  assert.match(run("components/layout/PlanPill.tsx"), /if \(!access\.billing\) \{ return null; \}/);
});

test("nothing leads to billing: no Billing or Add money in the palette, no agency Billing nav item, billing addresses are forwarded", () => {
  const pal = run("components/shared/CommandPalette.tsx");
  assert.ok(!/label: 'Billing'/.test(pal) && !/label: 'Add money'/.test(pal));
  assert.ok(!/label: "Billing"/.test(run("components/layout/agency/AgencyNav.tsx")));
  const router = run("router.tsx");
  assert.ok(!/dash\(settingsRoute, "billing/.test(router) && !/dash\(agencyRoute, "billing"/.test(router));
  assert.match(router, /forward\(settingsRoute, "billing\/\{-\$tab\}", "\/app\/settings\/workspace"\)/);
  assert.match(router, /forward\(agencyRoute, "billing", "\/app\/agency\/clients"\)/);
});
