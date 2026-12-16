// Static inventory of every interactive control in the personalization modal source and whether hovering it can show help.
//   node scripts/audit-modal-controls.mjs            summary + worst files
//   node scripts/audit-modal-controls.mjs --list <file-substring>   every uncovered control in matching files, with line numbers
//   node scripts/audit-modal-controls.mjs --check    exit 1 when essential-path coverage is below 95%
//   node scripts/audit-modal-controls.mjs --json out.json   also write every control with its status
// A control counts as covered when it sits inside an editor <Tip>, carries data-help-text / data-help-name, or its label resolves in
// lib/help/personalizationHelp.js or the shared studio copy. Complements audit-tooltip-coverage.mjs --modal (live DOM, visible states only).
import { TESTID_HELP } from '../src/features/personalization/help/testidHelp.js';
import ts from 'typescript';
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { resolveStudioHelp } from '../src/lib/help/studioHelp.js';
import { resolvePersonalizationHelp } from '../src/lib/help/personalizationHelp.js';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../src/features/personalization/shared/personalization');
const files = []; (function w(d){ for (const f of fs.readdirSync(d,{withFileTypes:true})) { const p=path.join(d,f.name); if (f.isDirectory()) { if (f.name!=='__tests__') w(p); } else if (/\.tsx$/.test(f.name)) files.push(p); } })(root);
const TAGS = new Set(['button','select','input','textarea','summary']);
const rows = [];
for (const file of files) {
  const sf = ts.createSourceFile(file, fs.readFileSync(file,'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const strOf = (init) => { if (!init) return null; if (ts.isStringLiteral(init)) return init.text; if (ts.isJsxExpression(init) && init.expression) { const e=init.expression; if (ts.isStringLiteral(e)||ts.isNoSubstitutionTemplateLiteral(e)) return e.text; if (ts.isTemplateExpression(e)) return e.head.text+'${…}'+e.templateSpans.map(s=>s.literal.text).join('${…}'); } return init.text ?? null; };
  const textOf = (el) => (el.children||[]).map(c => ts.isJsxText(c) ? c.text : ts.isJsxExpression(c) && c.expression && (ts.isStringLiteral(c.expression)) ? c.expression.text : ts.isJsxElement(c) && !/^(button|select|input)$/.test(c.openingElement.tagName.getText()) ? textOf(c) : '').join(' ').replace(/\s+/g,' ').trim();
  // <label htmlFor="x">Text</label>: the hover layer reads that text for the control with id x.
  const labelFor = {};
  const pre = (n) => { if (ts.isJsxElement(n) && n.openingElement.tagName.getText() === 'label') { for (const a of n.openingElement.attributes.properties) if (ts.isJsxAttribute(a) && a.name.getText() === 'htmlFor') { const id = strOf(a.initializer); const tx = textOf(n); if (id && tx) labelFor[id] = tx; } } ts.forEachChild(n, pre); };
  pre(sf);
  const visit = (n, tipped) => {
    let t = tipped;
    if (ts.isJsxElement(n) && n.openingElement.tagName.getText()==='Tip') t = true;
    const open = ts.isJsxElement(n) ? n.openingElement : ts.isJsxSelfClosingElement(n) ? n : null;
    if (open) {
      const tag = open.tagName.getText(); const attrs = {};
      for (const a of open.attributes.properties) if (ts.isJsxAttribute(a)) attrs[a.name.getText()] = strOf(a.initializer);
      const isCtl = TAGS.has(tag) || attrs.role === 'button' || attrs.role === 'tab' || attrs.role === 'slider';
      const hiddenFile = tag === 'input' && attrs.type === 'file' && /hidden|sr-only/.test(attrs.className || '');
      if (isCtl && attrs.type !== 'hidden' && !hiddenFile) {
        const text = ts.isJsxElement(n) ? textOf(n) : '';
        // A label picked by a ternary, e.g. {on ? 'Hide' : 'Show'}: every string it can show must resolve.
        const lits = [];
        if (!text && ts.isJsxElement(n)) for (const c of n.children) if (ts.isJsxExpression(c) && c.expression) { const w = (e) => { if (ts.isStringLiteral(e) || ts.isNoSubstitutionTemplateLiteral(e)) lits.push(e.text); else ts.forEachChild(e, w); }; w(c.expression); }
        const label = attrs['data-help'] || attrs['aria-label'] || text || (attrs.id && labelFor[attrs.id]) || attrs.placeholder || attrs.title || '';
        const dynamic = !label && ('aria-label' in attrs || ts.isJsxElement(n));
        const clean = label.replace(/&amp;/g,'&').replace(/\$\{…\}/g,' ').replace(/\s+/g,' ').trim();
        const own = !!(attrs['data-help-text'] || attrs['data-help-name'] || 'data-help-text' in attrs);
        const litsOk = !label && lits.length > 0 && lits.every((x) => resolvePersonalizationHelp(x.replace(/\s+/g,' ').trim()) || resolveStudioHelp(x.replace(/\s+/g,' ').trim()));
        const dynHelp = ('data-help' in attrs) && (!attrs['data-help'] || /\$\{…\}/.test(attrs['data-help'])); // a computed data-help: the live audit checks what it resolves to
        const byTestId = !!TESTID_HELP[attrs['data-testid'] || ''] || /\$\{…\}/.test(attrs['data-testid'] || ''); // templated ids are checked by the live audit
        const hit = t || own || byTestId || litsOk || dynHelp || (clean && (resolvePersonalizationHelp(clean) || resolveStudioHelp(clean) || (attrs['data-help'] && resolveStudioHelp(attrs['data-help'])))) ;
        rows.push({ f: path.relative(root,file), line: sf.getLineAndCharacterOfPosition(n.getStart()).line+1, tag, label: clean || lits.join(' | '), status: t ? 'tip' : own ? 'covered' : hit ? 'covered' : (clean || lits.length) ? 'uncovered' : 'dynamic/unlabeled', testid: attrs['data-testid']||'' });
      }
    }
    ts.forEachChild(n, c => visit(c, t));
  };
  visit(sf, false);
}
// Not on the path to a finished video: tours, error/recovery screens, the Q&A assistant, gallery paging, resume banner. These are
// reported separately and do not count against coverage (see the plan: tooltips only where they help someone make the video).
const CHROME = /(EditorTour|RecoveryViews|ResumeProjectBanner|LocalAINotice|AIAssistPanel|DemoGalleryControls|DesignGallery|AdvancedWorkspace)\.tsx$/;
for (const r of rows) if (r.status !== 'covered' && r.status !== 'tip' && CHROME.test(r.f)) r.status = 'chrome';
const jsonIdx = process.argv.indexOf('--json');
if (jsonIdx >= 0) fs.writeFileSync(process.argv[jsonIdx + 1], JSON.stringify(rows, null, 1));
const c = {}; rows.forEach((r) => { c[r.status] = (c[r.status] || 0) + 1; });
const done = (c.covered || 0) + (c.tip || 0);
const essential = rows.length - (c.chrome || 0);
console.log(`files ${files.length}  controls ${rows.length}  essential ${essential}  covered ${done} (${((done / essential) * 100).toFixed(0)}% of essential)  ${JSON.stringify(c)}`);
const gaps = rows.filter((r) => r.status !== 'covered' && r.status !== 'tip' && r.status !== 'chrome');
const listIdx = process.argv.indexOf('--list');
if (listIdx >= 0) {
  const want = process.argv[listIdx + 1] || '';
  for (const r of gaps.filter((g) => g.f.includes(want))) console.log(`${r.f}:${r.line}  ${r.tag.padEnd(8)} ${r.status.padEnd(17)} ${JSON.stringify(r.label.slice(0, 60))} ${r.testid}`);
} else {
  const by = {}; gaps.forEach((r) => { (by[r.f] ??= []).push(r); });
  for (const [f, rs] of Object.entries(by).sort((a, b) => b[1].length - a[1].length).slice(0, 25)) console.log(String(rs.length).padStart(4), f);
}
if (process.argv.includes('--check') && done / essential < 0.95) process.exit(1);
