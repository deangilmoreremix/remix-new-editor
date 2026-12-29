// Slice final34: render-time compat for the web renderer, additive to renderCompatFinal23.js (one call at the end of applyRenderCompatFinal20). RENDERING only.
//
//  applyPseudoVisibilityCompat  camcorder-hud lost the battery's inner bar (::before) and nub (::after) in the export (385 px at every sample time, PASS in final5).
//                               Cause (measured with harness/f34probe-dom.mjs and htmlprobe.tsx `seq:` bisect: pseudo + renderCompat alone 1395 white px in the
//                               battery crop, adding only applyHiddenSubtreeCompat 535): the renderer lays its whole scaffold out with `visibility: hidden`, so the
//                               computed style of every element AND pseudo-element reads `hidden` while rendering. applyPseudoCompat copies the computed style of
//                               ::before / ::after onto a real <span> (inline `visibility: hidden`), and applyHiddenSubtreeCompat (final13), which treats an inline
//                               `visibility: hidden` as the author's choice, then sets opacity 0 on the copy. The copy is only hidden when the author's own
//                               ::before / ::after rule says so: otherwise the inline value is the scaffold's and is removed.

//  applyStaleShadowCompat       rui:neon-flicker-text (3153 px at 0.8 s, the letter "g" lit pink in the export, dark in the preview; the same at 0.8667 s for the "l"). The tube
//                               letters change their inline `text-shadow` per frame (lit: four glows, unlit: `none`). applyTextShadowCompat (renderCompat) records the
//                               author's inline value in `data-hf-ts` when it converts a shadow into copies, sets the element's inline text-shadow to `none`, and at the
//                               start of the next pass gives the RECORDED value back when the inline value is `none`. When React itself has just written `none` (the
//                               letter went from lit to unlit in this frame) that look-alike is taken for the compat's own `none`: the old glow is restored on an unlit
//                               letter and converted again (pink, glowing, cold-glass colour). Every lit -> unlit frame was wrong, which is why only 0.8 s (frame 24, "g"
//                               lit at 23) and 0.8667 s (frame 26) differed. Fix: this pass runs FIRST in applyRenderCompat and, for an element carrying `data-hf-ts`, reads the
//                               value React wants from its props (`__reactProps$...`.style.textShadow) and records that as the value to give back.

const XHTML = 'http://www.w3.org/1999/xhtml';
const TS_MARK = 'data-hf-ts';

/** The inline style object React last committed for `el` (its `__reactProps$` entry), or null when the element is not React-managed. */
export function reactInlineStyle(el) {
  for (const k of Object.keys(el)) if (k.startsWith('__reactProps$')) { const st = el[k]?.style; return st && typeof st === 'object' ? st : null; }
  return null;
}

/** Updates the recorded shadow of every converted element to what React currently wants (see the header). Returns how many records changed. Re-runnable. */
export function applyStaleShadowCompat(root) {
  if (!root) return 0;
  let n = 0;
  for (const el of [root, ...root.querySelectorAll(`[${TS_MARK}]`)]) {
    if (!el.hasAttribute?.(TS_MARK)) continue;
    const st = reactInlineStyle(el);
    if (!st || typeof st.textShadow !== 'string') continue;
    let rec; try { rec = JSON.parse(el.getAttribute(TS_MARK)); } catch { continue; }
    if (el.style.textShadow !== 'none') continue; // React wrote a real shadow: the pass leaves it alone already
    if (st.textShadow === 'none' && rec.shadow !== 'none') { rec.shadow = 'none'; el.setAttribute(TS_MARK, JSON.stringify(rec)); n++; }
  }
  return n;
}

/** The selector of a rule with its trailing ::before / ::after / :before / :after (and any pseudo-element) removed, or null for a rule that is not about one. */
export function pseudoRuleBase(selector, which) {
  const m = new RegExp(`^(.*?)::?${which}\\s*$`).exec(selector.trim());
  return m ? (m[1].trim() || '*') : null;
}

function collectRules(rules, out) {
  for (const r of rules || []) {
    if (r.selectorText !== undefined && r.style) out.push(r);
    else if (r.cssRules && !/keyframes|font-face/i.test(r.constructor?.name || '')) collectRules(r.cssRules, out);
  }
}

/** True when an authored ::before / ::after rule of a same-document sheet that applies to `host` declares `visibility: hidden` (last matching declaration wins). */
export function authoredPseudoHidden(host, which, doc) {
  const rules = [];
  for (const sh of doc.styleSheets) { let cr; try { cr = sh.cssRules; } catch { continue; } collectRules(cr, rules); }
  let hidden = false;
  for (const r of rules) {
    if (!r.style.visibility) continue;
    for (const part of r.selectorText.split(',')) {
      const base = pseudoRuleBase(part, which);
      if (base === null) continue;
      let hit = false; try { hit = host.matches(base); } catch { /* a selector the engine will not match */ }
      if (hit) hidden = r.style.visibility.trim() === 'hidden';
    }
  }
  return hidden;
}

/** Takes the scaffold's inline `visibility: hidden` off the spans applyPseudoCompat made (unless the authored pseudo rule hides them). Returns how many were fixed. */
export function applyPseudoVisibilityCompat(root, doc = typeof document !== 'undefined' ? document : null) {
  if (!doc || !root) return 0;
  let n = 0;
  for (const span of root.querySelectorAll('[data-hf-pseudo]')) {
    if (span.namespaceURI !== XHTML || span.style.visibility !== 'hidden') continue;
    const which = span.getAttribute('data-hf-pseudo');
    if (span.parentElement && authoredPseudoHidden(span.parentElement, which, doc)) continue;
    span.style.removeProperty('visibility'); n++;
  }
  return n;
}

/** Runs the passes that must happen BEFORE the rest of applyRenderCompat (the stale shadow record). */
export function applyRenderCompatFinal24Pre(root) {
  return applyStaleShadowCompat(root);
}

export function applyRenderCompatFinal24(root, doc = typeof document !== 'undefined' ? document : null) {
  return applyPseudoVisibilityCompat(root, doc);
}
