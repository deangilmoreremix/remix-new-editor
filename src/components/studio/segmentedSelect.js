// Turns a <select> with a short option list into a segmented control.
//
// The <select> stays in the DOM as the source of truth (same id / name / value /
// change events), so existing handlers, saved presets, "Try an example" and
// tests keep working; it is only visually hidden. Selecting a segment sets the
// select's value and dispatches `input` + `change`; setting `select.value`
// from code (presets, share links, examples) updates the highlighted segment.

import { WORKBENCH_THEME } from '../../lib/workbenchTheme.js';
import { resolveStudioHelp } from '../../lib/help/studioHelp.js';

// Null outside a DOM (SSR / prerender / no-DOM test runners): segmentizeSelect then no-ops.
const valueDescriptor = typeof window !== 'undefined' && window.HTMLSelectElement
  ? Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value')
  : null;

/** Short lists only: <= maxOptions options, none longer than maxLabel characters. */
export const isSegmentable = (select, { maxOptions = 5, maxLabel = 12 } = {}) => {
  const options = Array.from(select.options);
  return options.length >= 2 && options.length <= maxOptions && options.every((o) => (o.textContent || '').trim().length <= maxLabel);
};

export function segmentizeSelect(select, opts) {
  if (!valueDescriptor || !select || select.dataset.segmented || !isSegmentable(select, opts)) return false;
  select.dataset.segmented = 'true';

  const group = document.createElement('div');
  group.className = WORKBENCH_THEME.segmentGroup;
  group.setAttribute('role', 'radiogroup');
  if (select.id) group.setAttribute('aria-label', select.id);
  // Hover help: the field's name ("aspect ratio") resolves to the shared copy; otherwise a generic line.
  const fieldName = (select.id || '').replace(/^.*?(?:field-|-)(?=[^-]+$)/, '').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').trim().toLowerCase();
  if (fieldName && resolveStudioHelp(fieldName)) group.dataset.help = fieldName;
  else if (fieldName) { group.dataset.helpName = fieldName.replace(/^./, (c) => c.toUpperCase()); group.dataset.helpText = 'Click an option to choose it.'; }

  const buttons = Array.from(select.options).map((option) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.setAttribute('role', 'radio');
    btn.dataset.value = option.value;
    btn.textContent = (option.textContent || option.value).trim();
    btn.onclick = () => {
      if (select.value === option.value) return;
      select.value = option.value;
      select.dispatchEvent(new Event('input', { bubbles: true }));
      select.dispatchEvent(new Event('change', { bubbles: true }));
    };
    group.appendChild(btn);
    return btn;
  });

  // Radiogroup keyboard pattern: one tab stop (the checked segment, or the first
  // when nothing matches), arrow keys move + select, Home/End jump.
  const sync = () => {
    const activeIndex = buttons.findIndex((btn) => btn.dataset.value === select.value);
    buttons.forEach((btn, i) => {
      const active = i === activeIndex;
      btn.className = active ? WORKBENCH_THEME.segmentGroupBtnActive : WORKBENCH_THEME.segmentGroupBtn;
      btn.setAttribute('aria-checked', active ? 'true' : 'false');
      btn.tabIndex = active || (activeIndex === -1 && i === 0) ? 0 : -1;
    });
  };
  group.addEventListener('keydown', (e) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    const from = buttons.indexOf(e.target);
    let next;
    if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = buttons.length - 1;
    else if (step && from !== -1) next = (from + step + buttons.length) % buttons.length;
    else return;
    e.preventDefault();
    buttons[next].focus();
    buttons[next].click();
  });

  // Keep the highlighted segment in step with programmatic `select.value = ...`.
  Object.defineProperty(select, 'value', {
    configurable: true,
    get() { return valueDescriptor.get.call(this); },
    set(v) { valueDescriptor.set.call(this, v); sync(); },
  });
  select.addEventListener('change', sync);
  select.addEventListener('input', sync);

  // Visually hidden but still present, sized and focusable-by-script (tests, forms).
  Object.assign(select.style, { position: 'absolute', width: '1px', height: '1px', opacity: '0', pointerEvents: 'none', overflow: 'hidden' });
  select.tabIndex = -1;
  select.setAttribute('aria-hidden', 'true');
  select.parentNode.insertBefore(group, select);
  sync();
  return true;
}

/** Segmentize every matching short select under `root` (safe to call repeatedly). */
export function segmentizeAll(root, selector, opts) {
  let count = 0;
  root.querySelectorAll(selector).forEach((select) => { if (segmentizeSelect(select, opts)) count++; });
  return count;
}
