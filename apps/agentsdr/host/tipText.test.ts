import { describe, expect, test } from "bun:test";
import { allLinks } from "../src/components/nav/navConfig";
import { SETTINGS_NAV } from "../src/components/settings/settingsNav";
import { LINK_TIPS, tipFor } from "./overlay/src/components/help/tipText";

describe("tooltips", () => {
  test("every side menu and Settings link has one (an upstream upgrade that adds a page fails here)", () => {
    const settings = SETTINGS_NAV.flatMap((s) => s.items.flatMap((i) => ("children" in i && i.children ? i.children : [i])));
    const missing = [...allLinks(), ...settings].map((l) => l.href).filter((href) => !LINK_TIPS[href]);
    expect(missing).toEqual([]);
  });
  test("matches links by address and buttons by name", () => {
    expect(tipFor({ href: "/leads?tab=companies" })).toBe(LINK_TIPS["/leads"]);
    expect(tipFor({ name: "  + Add   column " })).toContain("Add a column");
    expect(tipFor({ href: "https://example.com/leads", name: "Something else" })).toBeNull();
    expect(tipFor({ name: "constructor" })).toBeNull();
    expect(tipFor({ name: "Active 2", page: "/outreach/campaigns" })).toBe("Campaigns that are sending.");
    expect(tipFor({ name: "Email", page: "/analytics" })).toBe("Email results only.");
    expect(tipFor({ name: "Email", page: "/leads" })).toContain("Email campaigns");
    expect(tipFor({ name: "More actions for Ann Lee" })).toContain("lead");
  });
});
