// Accessibility with axe-core, run on the homepage HTML inside jsdom. The page's own scripts are never executed (runScripts "outside-only" runs
// only the axe source we hand it), so a hostile page cannot run code in the pod. jsdom does no layout, so colour contrast is not measured.
import { createRequire } from 'node:module';
import { JSDOM } from 'jsdom';
import { clip, finding as f, result } from '../util.mjs';

const require = createRequire(import.meta.url);
let axeSource = null;
const IMPACT = { critical: 'fail', serious: 'fail', moderate: 'warn', minor: 'info' };
const COST = { critical: 14, serious: 9, moderate: 4, minor: 1 };

export async function accessibility(ctx) {
  const { home } = ctx;
  let axe;
  try {
    axeSource ||= require('node:fs').readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
    const dom = new JSDOM(home.html, { url: home.url, runScripts: 'outside-only', pretendToBeVisual: true });
    dom.window.eval(axeSource);
    axe = await dom.window.axe.run(dom.window.document, {
      resultTypes: ['violations', 'passes'], iframes: false,
      rules: { 'color-contrast': { enabled: false }, 'color-contrast-enhanced': { enabled: false }, 'scrollable-region-focusable': { enabled: false } },
    });
    dom.window.close();
  } catch (e) {
    return result('accessibility', 'Accessibility', [f('info', `The accessibility scan could not run on this page (${clip(e.message, 80)}).`)], { error: true });
  }

  const out = [];
  let penalty = 0;
  const violations = axe.violations.map((v) => ({ id: v.id, impact: v.impact, help: v.help, helpUrl: v.helpUrl, count: v.nodes.length }));
  for (const v of violations.sort((a, b) => COST[b.impact] - COST[a.impact])) {
    penalty += (COST[v.impact] || 1) * Math.min(3, 1 + Math.log2(v.count));
    out.push(f(IMPACT[v.impact] || 'info', `${v.help} (${v.count} element${v.count > 1 ? 's' : ''}, ${v.impact}).`, v.impact === 'minor' ? undefined : `See ${v.helpUrl}`, v.impact === 'critical' ? 2 : 1));
  }
  const score = Math.max(0, Math.round(100 - penalty));
  if (!violations.length) out.unshift(f('pass', `axe-core found no accessibility violations on the homepage (${axe.passes.length} rules passed).`, undefined, 3));
  else out.unshift(f(score >= 80 ? 'pass' : score >= 55 ? 'warn' : 'fail', `${violations.length} accessibility issue${violations.length > 1 ? 's' : ''} on the homepage; ${axe.passes.length} rules passed.`, undefined, 3));
  out.push(f('info', 'Colour contrast and keyboard behaviour are not measured by this scan. They need a real browser.'));
  const r = result('accessibility', 'Accessibility', out, { violations, passes: axe.passes.length });
  r.score = out.some((x) => x.severity === 'pass' || x.severity === 'warn' || x.severity === 'fail') ? score : null;
  return r;
}
