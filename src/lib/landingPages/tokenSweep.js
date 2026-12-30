/**
 * Safety net for a rendered page a visitor (or the owner, in "preview as prospect") reads: after the page draws, any text or
 * accessibility attribute (alt, aria-label, title, placeholder, button value) that still holds a raw {{token}} gets it filled from the
 * prospect's values, or its fallback, or nothing. A visitor never sees braces, whatever field the owner put a token in.
 * Works on the DOM that is shown and keeps watching it (the page redraws as the visitor uses it). Never reads or sends anything.
 */
import { fillTokens } from './templates.js';

const ATTRS = ['alt', 'aria-label', 'title', 'placeholder', 'aria-description'];
const SKIP = new Set(['SCRIPT', 'STYLE', 'TEXTAREA']);
const RAW = /\{\{/;

export function sweepNode(root, tokens = {}) {
  if (!root) return 0;
  let n = 0;
  const fix = (s) => fillTokens(s, tokens).replace(/\{\{|\}\}/g, '');   // text keeps its own spacing (it sits between other inline words)
  const fixAttr = (s) => fix(s).replace(/ {2,}/g, ' ').trim();
  const visit = (el) => {
    if (!el || el.nodeType !== 1 || SKIP.has(el.tagName)) return;
    for (const a of ATTRS) { const v = el.getAttribute?.(a); if (v && RAW.test(v)) { el.setAttribute(a, fixAttr(v)); n += 1; } }
    if (el.tagName === 'INPUT' && /^(submit|button)$/i.test(el.type || '')) { const v = el.getAttribute('value'); if (v && RAW.test(v)) { el.setAttribute('value', fixAttr(v)); n += 1; } }
    for (const c of el.childNodes) {
      if (c.nodeType === 3) { if (RAW.test(c.nodeValue || '')) { c.nodeValue = fix(c.nodeValue); n += 1; } } else visit(c);
    }
  };
  visit(root);
  return n;
}

/** Sweep now and whenever the page changes. Returns a function that stops watching. */
export function watchTokens(root, tokens = {}) {
  sweepNode(root, tokens);
  const Obs = globalThis.MutationObserver;
  if (!Obs || !root) return () => {};
  let busy = false;
  const obs = new Obs(() => { if (busy) return; busy = true; try { sweepNode(root, tokens); } finally { busy = false; obs.takeRecords(); } });
  obs.observe(root, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  return () => obs.disconnect();
}
