"use client";

// SmartVideo host layer: one delegated tooltip for the whole app, shown on pointer hover and keyboard focus. Upstream files are
// not touched: controls are recognised by their address or name (tipText.ts), so an upstream change only loses a tip, never breaks a page.
import { useEffect, useId, useState } from "react";
import { tipFor } from "./tipText";

const DELAY_MS = 450;
const WIDTH = 260;

type Tip = { text: string; top: number; left: number };

/** The name of the button that opened a menu, which the menu points at with aria-labelledby. */
function menuName(menu: Element | null): string {
  const trigger = document.getElementById(menu?.getAttribute("aria-labelledby") ?? "");
  return trigger?.getAttribute("aria-label") || trigger?.textContent || "";
}

export function HelpTips() {
  const id = useId();
  const [tip, setTip] = useState<Tip | null>(null);

  useEffect(() => {
    let timer: number | undefined;
    let current: Element | null = null;
    const hide = () => {
      window.clearTimeout(timer);
      current?.removeAttribute("aria-describedby");
      current = null;
      setTip(null);
    };
    const show = (event: Event) => {
      const el = event.target instanceof Element ? event.target.closest("a[href], button, input, select, textarea, [role='button'], [role='tab'], [role='combobox'], [role='switch'], [role='radio'], [role='checkbox'], [role='menuitem'], [role='menuitemcheckbox'], [role='menuitemradio']") : null;
      if (el === current) return;
      hide();
      if (!el || el.getAttribute("title")) return; // the browser already shows that one
      const field = el instanceof HTMLInputElement || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement;
      const name = el.getAttribute("aria-label") || (field ? (el.labels?.[0]?.textContent ?? el.getAttribute("placeholder")) : el.textContent);
      // A row of data (a person, a message) is not a control to explain.
      const text = tipFor({ href: el.getAttribute("href"), name, page: window.location.pathname,
        field: field || el.getAttribute("role") === "checkbox",
        role: el.getAttribute("role") || el.tagName.toLowerCase(), row: Boolean(el.closest("tbody, [role='row']")),
        menu: menuName(el.closest("[role='menu']")) });
      if (!text) return;
      current = el;
      timer = window.setTimeout(() => {
        const r = el.getBoundingClientRect();
        // Beside a wide menu row, otherwise under the control; kept inside the window.
        const beside = r.left < 40 && r.width > 100;
        // A menu's items: the tip goes to the side, so it does not cover the next choice.
        const inMenu = Boolean(el.closest("[role='menu']"));
        const aside = r.right + 10 + WIDTH < window.innerWidth ? r.right + 10 : Math.max(8, r.left - WIDTH - 10);
        const left = beside ? r.right + 10 : inMenu ? aside : Math.max(8, Math.min(r.left, window.innerWidth - WIDTH - 8));
        const below = r.bottom + 8;
        const top = beside || inMenu ? Math.min(r.top, window.innerHeight - 90) : below + 90 > window.innerHeight ? r.top - 70 : below;
        el.setAttribute("aria-describedby", id);
        setTip({ text, top, left });
      }, DELAY_MS);
    };
    const leave = (event: PointerEvent) => {
      if (current && !(event.relatedTarget instanceof Node && current.contains(event.relatedTarget))) hide();
    };
    // Any typing (and Escape) puts the tip away, so it never covers what is being written. Tab moves focus, which shows the next one.
    const key = (event: KeyboardEvent) => event.key !== "Tab" && hide();
    document.addEventListener("pointerover", show);
    document.addEventListener("pointerout", leave);
    document.addEventListener("focusin", show);
    document.addEventListener("focusout", hide);
    document.addEventListener("pointerdown", hide);
    document.addEventListener("keydown", key);
    window.addEventListener("scroll", hide, true);
    return () => {
      hide();
      document.removeEventListener("pointerover", show);
      document.removeEventListener("pointerout", leave);
      document.removeEventListener("focusin", show);
      document.removeEventListener("focusout", hide);
      document.removeEventListener("pointerdown", hide);
      document.removeEventListener("keydown", key);
      window.removeEventListener("scroll", hide, true);
    };
  }, [id]);

  if (!tip) return null;
  return (
    <div
      id={id}
      role="tooltip"
      style={{ top: tip.top, left: tip.left, maxWidth: WIDTH }}
      className="pointer-events-none fixed z-[9999] rounded-lg border border-stroke-soft-200 bg-bg-white-0 px-3 py-2 text-paragraph-xs text-text-strong-950 shadow-lg"
    >
      {tip.text}
    </div>
  );
}
