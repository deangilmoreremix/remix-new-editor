/**
 * Accessibility checks that run on the server without a browser: axe-core against a jsdom rendering of the HTML, and
 * html-validate on the markup. jsdom has no layout, so axe's colour-contrast rule cannot run here (it is switched off and
 * reported as "needs a browser"); the headless path (auditCapture) runs the full rule set.
 */
import { JSDOM } from 'jsdom';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { HtmlValidate } from 'html-validate';

let axeText = '';
/**
 * The axe-core script as text (read from the package file, never executed in the host process, so it cannot disturb a
 * server that has no DOM). Injected into jsdom here, and into Chromium by the headless capture.
 */
export function axeSource() {
  if (axeText) return axeText;
  // Resolved from the working directory (project root on the Next server, the function folder on Netlify): this file is
  // compiled to CommonJS by Next, where import.meta is a syntax error.
  const req = createRequire(join(process.cwd(), 'noop.js'));
  axeText = readFileSync(req.resolve('axe-core/axe.min.js'), 'utf8');
  return axeText;
}

/** @returns {Promise<{ok:boolean, mode:'jsdom', violations:object[], passes:number, incomplete:number, error?:string, note:string}>} */
export async function runAxeInJsdom(html, url = 'https://example.invalid/') {
  const note = 'Run on the page HTML without layout: colour-contrast and visibility rules need a real browser and were not run.';
  let dom;
  try {
    dom = new JSDOM(String(html || ''), { url, runScripts: 'outside-only', pretendToBeVisual: true });
    dom.window.eval(axeSource());
    const results = await dom.window.axe.run(dom.window.document, { resultTypes: ['violations'], rules: { 'color-contrast': { enabled: false }, 'color-contrast-enhanced': { enabled: false }, region: { enabled: false } } });
    return { ok: true, mode: 'jsdom', violations: results.violations.map(slimViolation), passes: results.passes.length, incomplete: results.incomplete.length, note };
  } catch (e) {
    return { ok: false, mode: 'jsdom', violations: [], passes: 0, incomplete: 0, error: e instanceof Error ? e.message.split('\n')[0] : String(e), note };
  } finally { dom?.window.close(); }
}

export const slimViolation = (v) => ({ id: v.id, impact: v.impact || 'minor', help: v.help, description: v.description, helpUrl: v.helpUrl, tags: (v.tags || []).filter((t) => /^wcag|^best/.test(t)).slice(0, 4), nodes: (v.nodes || []).slice(0, 4).map((n) => ({ html: String(n.html || '').slice(0, 200), target: (n.target || []).join(' '), summary: String(n.failureSummary || '').split('\n').slice(0, 2).join(' ').slice(0, 220) })), nodeCount: (v.nodes || []).length });

/** html-validate on the markup: structural problems (duplicate ids, bad nesting, missing attributes). */
export async function runHtmlValidate(html) {
  try {
    const hv = new HtmlValidate({ extends: ['html-validate:recommended'], rules: { 'no-inline-style': 'off', 'prefer-native-element': 'off', 'require-sri': 'off', 'no-trailing-whitespace': 'off', 'element-permitted-content': 'warn', 'attribute-allowed-values': 'warn', 'void-style': 'off', 'doctype-style': 'off', 'no-redundant-role': 'off', 'wcag/h30': 'error', 'wcag/h32': 'warn', 'wcag/h36': 'error', 'wcag/h37': 'error', 'wcag/h67': 'warn', 'wcag/h71': 'warn' } });
    const report = await hv.validateString(String(html || '').slice(0, 600000));
    const messages = (report.results || []).flatMap((r) => r.messages || []);
    return { ok: true, messages: messages.map((m) => ({ ruleId: m.ruleId || '', severity: m.severity === 2 ? 'error' : 'warn', message: String(m.message || '').slice(0, 200), line: m.line, column: m.column, selector: m.selector || '' })) };
  } catch (e) {
    return { ok: false, messages: [], error: e instanceof Error ? e.message.split('\n')[0] : String(e) };
  }
}
