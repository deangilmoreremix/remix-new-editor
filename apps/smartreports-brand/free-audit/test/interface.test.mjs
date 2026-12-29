// The audit page reads as the eight sections of the product brief, each once, in order, with a jump bar; no card is duplicated and no studio is added.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { Script } from 'node:vm';
import { describe, it } from 'node:test';

const app = readFileSync(new URL('../../studio/audit.js', import.meta.url), 'utf8');
const css = readFileSync(new URL('../../studio/studio.css', import.meta.url), 'utf8');
const report = app.slice(app.indexOf('function report(r, id)'), app.indexOf('function report(r, id)') + 6500);

describe('the eight sections', () => {
  const ids = ['s-new', 's-overview', 's-competitors', 's-findings', 's-opps', 's-reports', 's-proposal', 's-history'];
  it('has a jump bar that links to all eight, in order', () => {
    const bar = app.slice(app.indexOf('function jumpBar()'), app.indexOf('function report(r, id)'));
    let at = -1; for (const id of ids) { const i = bar.indexOf(`'${id}'`); assert.ok(i > at, `${id} is in the bar, after the one before it`); at = i; }
    assert.match(bar, /aria-label': 'Sections of this audit'/); assert.match(bar, /goTo\(t\)/);
  });
  it('gives each section a heading and an anchor, once', () => {
    for (const id of ['s-overview', 's-competitors', 's-findings', 's-opps', 's-reports', 's-proposal']) assert.equal((report.match(new RegExp(`section\\('${id}'`, 'g')) || []).length, 1, id);
    assert.equal((app.match(/id: 's-new'/g) || []).length, 1, 'the form is the first section'); assert.equal((app.match(/id: 's-history'/g) || []).length, 1, 'the history list is the last');
    for (const t of ['Business overview', 'Competitors', 'Website and marketing findings', 'Marketing opportunities', 'Reports and downloads', 'Sales proposal']) assert.ok(report.includes(`'${t}'`), t);
  });
  it('puts each existing card in exactly one section, in the brief’s order', () => {
    const order = ['summaryCard(r)', 'profileCard(r)', 'comparisonCard(r)', 'footprintCards(r)', 'bars(r)', 'gscCard(r)', 'recommendationsCard(r, id)', 'opportunityCard(r)', 'nextStepsCard(id)', 'reportsCard(id)', 'packageCard(id)', 'proposalCard(id)', 'roiCard()'];
    let at = -1;
    for (const c of order) { assert.equal(report.split(c).length - 1, 1, `${c} appears once`); const i = report.indexOf(c); assert.ok(i > at, `${c} is after the previous card`); at = i; }
    assert.ok(report.indexOf("section('s-opps'") < report.indexOf('recommendationsCard(r, id)') && report.indexOf('recommendationsCard(r, id)') < report.indexOf("section('s-reports'"), 'recommendations sit under Marketing opportunities');
    assert.ok(report.indexOf("section('s-reports'") < report.indexOf('nextStepsCard(id)') && report.indexOf('nextStepsCard(id)') < report.indexOf('reportsCard(id)'), 'the direct actions come first in Reports');
  });
  it('corrects a jump that landed off its target because the page above it grew while it moved', () => {
    const go = app.slice(app.indexOf('function goTo(t)'), app.indexOf('function jumpBar()'));
    assert.match(go, /scrollIntoView\(\{ behavior: 'smooth'/); assert.match(go, /scrollend/); assert.match(go, /behavior: 'auto'/); assert.match(go, /after\(settle, 2200\)/, 'and a timer for a browser without the scrollend event');
    assert.match(css, /@media \(max-width: 640px\)\s*\{\s*\.sr-studio \.jump\s*\{[^}]*overflow-x:\s*auto/, 'one scrolling row on a phone, so the sticky bar does not eat the screen');
  });
  it('keeps the direct actions, adds no new page, and styles the bar so it sticks and prints away', () => {
    for (const label of ['Create personalized video', 'Practice', 'Create outreach message', 'Create video page', 'Create personalized thumbnail']) assert.ok(app.includes(label), label);
    assert.match(css, /\.sr-studio \.jump\s*\{[^}]*position:\s*sticky/); assert.match(css, /@media print\s*\{[^}]*\.sr-studio \.jump\s*\{\s*display:\s*none/); assert.match(css, /scroll-margin-top/);
    assert.match(report, /run a market scan/, 'the competitors section points to the existing market scan');
  });
});

describe('the page scripts', () => {
  it('every script the pod serves to the browser is valid JavaScript (a stray apostrophe in one string blanks the whole page)', () => {
    // The pod's own start (standalone.js) and the studio modules are ES modules; handoff.js and nav.js are classic scripts.
    const check = (dir, f) => assert.doesNotThrow(() => execFileSync(process.execPath, ['--check', fileURLToPath(new URL(f, dir))], { stdio: 'pipe' }), `${f} parses`);
    const ui = new URL('../src/ui/', import.meta.url); const studio = new URL('../../studio/', import.meta.url);
    const uiFiles = readdirSync(ui).filter((f) => f.endsWith('.js')); const studioFiles = readdirSync(studio).filter((f) => f.endsWith('.js'));
    assert.ok(uiFiles.length >= 4 && studioFiles.length >= 10);
    for (const f of ['handoff.js', 'nav.js']) assert.doesNotThrow(() => new Script(readFileSync(new URL(f, ui), 'utf8'), { filename: f }), `${f} parses as a classic script`);
    for (const f of uiFiles) check(ui, f);
    for (const f of studioFiles) check(studio, f);
  });
});
