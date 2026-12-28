/**
 * Rendered-page checks that qualityGate.auditDocument did not have (VP-043, 133): keyboard access, form accessibility,
 * reduced motion, clipped text and in-page links that go nowhere. Native DOM only (no axe-core): each rule is a few lines
 * over standard attributes. They are advice (never `critical`), so they cannot lock an existing page out of publishing.
 *
 * Each function takes `add(severity, rule, message, element)` from auditDocument so the issue shape stays in one place.
 * Rules that need layout (text clipping) report nothing in jsdom, where every size is 0, rather than guess.
 */

const NATIVE_INTERACTIVE = 'a[href],button,input:not([type=hidden]),select,textarea,summary,audio[controls],video[controls],[contenteditable=""],[contenteditable="true"]';
const isHidden = (el) => !!el.closest?.('[hidden],[aria-hidden="true"],template');
const focusable = (el) => el.matches?.(NATIVE_INTERACTIVE) || (el.hasAttribute('tabindex') && Number(el.getAttribute('tabindex')) >= 0);

/** Keyboard access: positive tabindex, click handlers or button roles on things the keyboard cannot reach, outlines removed, media without controls. */
export function auditKeyboard(doc, win, add) {
  doc.querySelectorAll('[tabindex]').forEach((el) => {
    if (Number(el.getAttribute('tabindex')) > 0) add('warning', 'positive-tabindex', 'A tabindex above 0 changes the keyboard order and usually confuses it. Use 0, or none.', el);
  });
  doc.querySelectorAll('[role="button"],[role="link"],[role="tab"],[role="menuitem"],[onclick]').forEach((el) => {
    if (isHidden(el) || focusable(el) || el.closest('[data-puck-dropzone],[data-puck-overlay]')) return;
    add('warning', 'not-keyboard-reachable', 'Something that acts like a button cannot be reached with the keyboard. Use a real button or link.', el);
  });
  doc.querySelectorAll('[style]').forEach((el) => {
    const s = el.getAttribute('style') || '';
    if (/outline\s*:\s*(none|0)\b/i.test(s) && !/box-shadow|border/i.test(s) && focusable(el)) add('warning', 'focus-outline-removed', 'The focus outline is removed, so keyboard users cannot see where they are.', el);
  });
  doc.querySelectorAll('video').forEach((v) => {
    const auto = v.hasAttribute('autoplay');
    if (!v.hasAttribute('controls') && !(auto && v.hasAttribute('muted') && v.hasAttribute('loop') && v.hasAttribute('playsinline'))) add('warning', 'video-no-controls', 'A video has no controls, so keyboard users cannot play or pause it.', v);
  });
  doc.querySelectorAll('iframe').forEach((f) => { if (!(f.getAttribute('title') || '').trim() && !isHidden(f)) add('warning', 'iframe-title', 'An embedded frame has no title for screen readers.', f); });
  doc.querySelectorAll('a[target="_blank"]').forEach((a) => {
    if (!/noopener|noreferrer/.test(a.getAttribute('rel') || '') && !/^(#|\/)/.test(a.getAttribute('href') || '')) add('info', 'blank-no-noopener', 'A link opens a new tab without rel="noopener".', a);
  });
}

/** In-page links (#section) whose target is not on the page. */
export function auditAnchors(doc, win, add) {
  doc.querySelectorAll('a[href^="#"]').forEach((a) => {
    const id = decodeURIComponent((a.getAttribute('href') || '').slice(1));
    if (!id || id === 'top') return;
    if (!doc.getElementById(id) && !doc.getElementsByName?.(id)?.length) add('warning', 'anchor-missing', `A link points to “#${id.slice(0, 30)}”, which is not on this page.`, a);
  });
}

const GROUPED = 'input[type=radio]';
/** Form accessibility beyond "has a label": a way to send it, grouped choices, label by placeholder only, autofill hints. */
export function auditForms(doc, win, add) {
  doc.querySelectorAll('form').forEach((form) => {
    if (isHidden(form)) return;
    const fields = form.querySelectorAll('input:not([type=hidden]):not([type=submit]):not([type=button]), textarea, select');
    if (!fields.length) return;
    if (!form.querySelector('button:not([type=button]):not([type=reset]), input[type=submit], input[type=image]')) add('warning', 'form-no-submit', 'A form has no send button, so it cannot be sent from the keyboard.', form);
    const radios = {};
    form.querySelectorAll(GROUPED).forEach((r) => { (radios[r.name || '?'] ||= []).push(r); });
    Object.values(radios).forEach((g) => {
      if (g.length > 1 && !g[0].closest('fieldset, [role="radiogroup"], [role="group"]')) add('warning', 'choice-group-unnamed', 'A group of choices has no group name (fieldset and legend) for screen readers.', g[0]);
    });
    fields.forEach((el) => {
      const t = (el.getAttribute('type') || 'text').toLowerCase();
      const labelled = el.getAttribute('aria-label') || el.getAttribute('aria-labelledby') || (el.id && doc.querySelector(`label[for="${el.id}"]`)) || el.closest('label');
      if (!labelled && el.getAttribute('placeholder') && !['hidden'].includes(t)) add('info', 'placeholder-only-label', 'A box is labelled only by its placeholder, which disappears while typing.', el);
      const hint = { email: 'email', tel: 'tel' }[t] || (/^(name|first.?name|last.?name|full.?name)$/i.test(el.getAttribute('name') || '') ? 'name' : '');
      if (hint && !el.hasAttribute('autocomplete')) add('info', 'autocomplete-missing', `A ${hint} box has no autocomplete hint, so browsers cannot fill it in.`, el);
      if (el.hasAttribute('required') && !el.hasAttribute('aria-required') && labelled && !/\*|required|\(req/i.test(el.closest('label')?.textContent || (el.id && doc.querySelector(`label[for="${el.id}"]`)?.textContent) || '')) {
        // natively announced as required by screen readers; only the visual cue is missing
        add('info', 'required-not-shown', 'A required box is not marked as required for sighted visitors.', el);
      }
    });
  });
}

const hasKeyframes = (sheet) => { try { return [...(sheet.cssRules || [])].some((r) => r.type === 7 || /^@keyframes/i.test(r.cssText || '')); } catch { return false; } };
const hasReducedMotionRule = (sheet) => { try { return [...(sheet.cssRules || [])].some((r) => /prefers-reduced-motion/i.test(r.conditionText || r.media?.mediaText || r.cssText?.slice(0, 120) || '')); } catch { return false; } };

/** Motion: moving content without a pause, and animation CSS with no prefers-reduced-motion rule anywhere. */
export function auditMotion(doc, win, add) {
  doc.querySelectorAll('marquee, blink').forEach((el) => add('warning', 'moving-content', 'Scrolling or blinking text cannot be paused.', el));
  doc.querySelectorAll('video[autoplay]').forEach((v) => { if (!v.hasAttribute('controls') && !v.hasAttribute('muted')) add('warning', 'autoplay-with-sound', 'A video starts by itself with no way to stop it.', v); });
  const sheets = [...(doc.styleSheets || [])];
  const animated = sheets.some(hasKeyframes);
  if (animated && !sheets.some(hasReducedMotionRule) && !/prefers-reduced-motion/i.test([...doc.querySelectorAll('style')].map((s) => s.textContent).join(' '))) {
    add('warning', 'reduced-motion-missing', 'The page animates but has no prefers-reduced-motion rule, so visitors who turn motion off still get it.', null);
  }
}

/** Text cut off by a fixed-size box (overflow hidden and the content is larger than the box). Needs real layout. */
export function auditClippedText(doc, win, add) {
  if (!win?.getComputedStyle) return;
  doc.querySelectorAll('body *').forEach((el) => {
    if (!el.clientWidth && !el.clientHeight) return;
    if (!el.childNodes || ![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) return;
    const cs = win.getComputedStyle(el);
    const clips = (v) => v === 'hidden' || v === 'clip';
    const ellipsis = cs.textOverflow === 'ellipsis' || /-webkit-box/.test(cs.display || '') || (cs.webkitLineClamp && cs.webkitLineClamp !== 'none');
    if (ellipsis) return;
    if ((clips(cs.overflowX) && el.scrollWidth > el.clientWidth + 2) || (clips(cs.overflowY) && el.scrollHeight > el.clientHeight + 2)) add('warning', 'text-clipped', 'Some text is cut off by its box. Make the box bigger or the text shorter.', el);
  });
}

/** Run every extra rule. */
export function auditExtras(doc, win, add) {
  [auditKeyboard, auditAnchors, auditForms, auditMotion, auditClippedText].forEach((fn) => { try { fn(doc, win, add); } catch { /* one failing rule must not hide the others */ } });
}
