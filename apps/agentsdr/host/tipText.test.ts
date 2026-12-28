import { describe, expect, test } from "bun:test";
import { allLinks } from "../src/components/nav/navConfig";
import { SETTINGS_NAV } from "../src/components/settings/settingsNav";
import { featureFor, FEATURES } from "./overlay/src/components/help/featureTips";
import { BUTTON_TIPS, LINK_TIPS, PAGE_TIPS, tipFor } from "./overlay/src/components/help/tipText";

describe("tooltips", () => {
  test("every side menu and Settings link has one (an upstream upgrade that adds a page fails here)", () => {
    const settings: { href: string }[] = SETTINGS_NAV.flatMap((s) => s.items.flatMap((i) => ("children" in i && i.children ? (i.children as { href: string }[]) : [i as { href: string }])));
    const missing = [...allLinks(), ...settings].map((l) => l.href).filter((href) => !LINK_TIPS[href]);
    expect(missing).toEqual([]);
  });
  test("matches links by address and buttons by name", () => {
    expect(tipFor({ href: "/leads?tab=companies" })).toBe(LINK_TIPS["/leads"]);
    expect(tipFor({ name: "  + Add   column " })).toContain("Add a column");
    expect(tipFor({ href: "https://example.com/leads", name: "Something else" })).toBeNull();
    expect(tipFor({ name: "constructor" })).toBeNull();
    expect(tipFor({ name: "Pricing", role: "menuitem", menu: "Classification: Pricing. Change" })).toContain("category");
    expect(tipFor({ name: "Send Pilot's follow-ups automatically", role: "switch" })).toContain("without asking");
    expect(tipFor({ name: "Active 2", page: "/outreach/campaigns" })).toBe("Campaigns that are sending.");
    expect(tipFor({ name: "Email", page: "/analytics" })).toBe("Email results only.");
    expect(tipFor({ name: "Email", page: "/leads" })).toContain("Email campaigns");
    expect(tipFor({ name: "More actions for Ann Lee" })).toContain("lead");
  });
});

describe("tooltip labels", () => {
  test("a specific label wins over a general one", () => {
    expect(tipFor({ name: "Follow up later…", role: "menuitem", page: "/crm/actions" })).toContain("aside");
    expect(tipFor({ name: "Mark “Call Ann (due today)” as done", page: "/outreach/tasks", role: "checkbox" })).toContain("Tick");
    expect(tipFor({ name: "Edit the draft to Ann Lee", role: "button", row: true, page: "/crm/actions" })).toContain("Change");
  });
  test("every entry can actually be matched", () => {
    expect(Object.entries(BUTTON_TIPS).filter(([name, tip]) => tipFor({ name }) !== tip).map(([name]) => name)).toEqual([]);
  });
});

describe("feature explanations", () => {
  test("every side menu and Settings page has one", () => {
    const settings: { href: string }[] = SETTINGS_NAV.flatMap((s) => s.items.flatMap((i) => ("children" in i && i.children ? (i.children as { href: string }[]) : [i as { href: string }])));
    const missing = [...allLinks(), ...settings].map((l) => l.href).filter((href) => !FEATURES[href]);
    expect(missing).toEqual([]);
  });
  test("a page below a feature is explained by it", () => {
    expect(featureFor("/outreach/campaigns/new")?.name).toBe("Email campaigns");
    expect(featureFor("/settings")?.name).toBe("General settings");
    expect(featureFor("/outreach/tasks")?.name).toBe("Tasks");
    expect(featureFor("/nowhere")).toBeNull();
  });
});

describe("deeper screens", () => {
  test("every page entry can actually be matched", () => {
    expect(PAGE_TIPS.flatMap(([page, tips]) => Object.keys(tips).filter((name) => !tipFor({ name, page })).map((name) => `${page} ${name}`))).toEqual([]);
    expect(PAGE_TIPS.flatMap(([, tips]) => Object.keys(tips)).filter((name) => name.endsWith("…"))).toEqual([]);
  });
  test("detail pages, pop-ups and set-up steps are explained", () => {
    expect(tipFor({ name: "Leads 15", page: "/outreach/campaigns/abc", role: "tab" })).toBe("Who is in this campaign.");
    expect(tipFor({ name: "1Name & goalWhat the calls are for", page: "/calling/campaigns", role: "button" })).toContain("Step 1");
    expect(tipFor({ name: "Reply to Ann Lee…from a@b.co", page: "/outreach/inbox", role: "button" })).toContain("reply");
    expect(tipFor({ name: "Klaviyo 12", page: "/domains", role: "button", pop: true })).toContain("Filter");
    expect(tipFor({ name: "", field: true, page: "/linkedin/campaigns/new" })).toContain("accounts");
  });
});
