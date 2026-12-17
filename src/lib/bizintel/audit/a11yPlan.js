/**
 * Prioritised accessibility improvement plan from axe results, html-validate messages and (optionally) rectangles
 * measured in a real browser. Pure; the runners are in a11yRun.js and the headless capture.
 */
import { issue } from './seoRules.js';

const IMPACT = { critical: 'high', serious: 'high', moderate: 'medium', minor: 'low' };
const HV_HIGH = new Set(['wcag/h30', 'wcag/h36', 'wcag/h37', 'no-dup-id', 'valid-id', 'input-missing-label', 'form-dup-name']);
const HV_IGNORE = new Set(['no-missing-references']);

export function buildA11yPlan({ axe = null, htmlValidate = null, browser = null, url = '' } = {}) {
  const items = [];
  const notes = [];
  for (const v of axe?.violations || []) {
    items.push({ ...issue(`axe-${v.id}`, 'accessibility', IMPACT[v.impact] || 'low', `${v.help} (${v.nodeCount} element${v.nodeCount === 1 ? '' : 's'})`, v.description, `${v.nodes[0]?.summary || 'Follow the linked guidance.'} More: ${v.helpUrl}`, url, v.nodes.slice(0, 2).map((n) => n.html)), source: 'axe-core', wcag: v.tags });
  }
  if (axe && !axe.ok) notes.push(`axe-core did not run: ${axe.error}`);
  if (axe?.note) notes.push(axe.note);
  const hv = (htmlValidate?.messages || []).filter((m) => !HV_IGNORE.has(m.ruleId));
  const byRule = new Map();
  hv.forEach((m) => byRule.set(m.ruleId, [...(byRule.get(m.ruleId) || []), m]));
  for (const [rule, list] of byRule) {
    const high = HV_HIGH.has(rule);
    items.push({ ...issue(`html-${rule || 'syntax'}`, 'accessibility', high ? 'medium' : 'low', `HTML validator: ${list[0].message} (${list.length}x)`, 'Markup problems can confuse assistive technology and browsers.', `Fix the "${rule || 'syntax'}" problem in the markup.`, url, list.slice(0, 2).map((m) => `line ${m.line}: ${m.selector || m.message}`)), source: 'html-validate' });
  }
  if (htmlValidate && !htmlValidate.ok) notes.push(`html-validate did not run: ${htmlValidate.error}`);
  if (browser?.contrast?.length && !(axe?.violations || []).some((v) => v.id === 'color-contrast')) items.push({ ...issue('browser-low-contrast', 'accessibility', 'high', `${browser.contrast.length} text elements have low colour contrast`, 'Measured in a real browser: text colour against its background is below the 4.5:1 level recommended by WCAG AA.', 'Darken the text or lighten the background on these elements.', url, browser.contrast.slice(0, 3).map((c) => `${c.text} (${c.ratio}:1)`)), source: 'browser' });
  if (browser?.tapTargets?.length) items.push({ ...issue('browser-tap-targets', 'accessibility', 'medium', `${browser.tapTargets.length} tap targets are smaller than 44x44 px`, 'Measured on a phone-width screen.', 'Make buttons and links at least 44x44 px, or add spacing around them.', url, browser.tapTargets.slice(0, 3).map((t) => `${t.label} (${t.w}x${t.h})`)), source: 'browser' });
  const order = { high: 0, medium: 1, low: 2 };
  items.sort((a, b) => order[a.severity] - order[b.severity]);
  return { items, notes, counts: { high: items.filter((i) => i.severity === 'high').length, medium: items.filter((i) => i.severity === 'medium').length, low: items.filter((i) => i.severity === 'low').length } };
}
