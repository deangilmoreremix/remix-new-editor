// [remix] Every labelled control in the Edit tab, shell and Export tab must have hover help (name, summary, definition, how to use).
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { resolveHelp, HELP } from '../lib/help/help-content';
// @ts-expect-error plain JS scanner shared with scripts/audit-timeline-help.mjs
import { controls, walk } from '../../../scripts/lib/scan-help-controls.mjs';

const ROOT = path.resolve(__dirname, '..', 'components');
const DIRS = ['edit', 'workspace', 'export', 'home'];

function files(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? files(path.join(dir, d.name)) : d.name.endsWith('.tsx') ? [path.join(dir, d.name)] : []));
}

/** Static labels written as title="..." / aria-label="..." / data-help="..." on a control. */
function labels(): Array<{ file: string; label: string }> {
  const out: Array<{ file: string; label: string }> = [];
  for (const d of DIRS) {
    for (const f of files(path.join(ROOT, d))) {
      const src = fs.readFileSync(f, 'utf8');
      for (const m of src.matchAll(/\b(?:title|aria-label|data-help)="([^"{}]+)"/g)) out.push({ file: path.relative(ROOT, f), label: m[1] });
    }
  }
  return out;
}

// Labels that are not controls (they name content, not an action) or that only repeat visible text next to them.
const NOT_CONTROLS = new Set<string>([
  'Left panel', 'Projects view', 'Library categories', 'Animation groups', 'Categories', 'Type', 'Groups', 'Topics', // [remix] landmark/tablist containers, not controls
  'Loading project', 'Processing media...', 'Copilot is thinking', 'Copilot response ready', 'Response ready', 'Navigate to page', 'Go up', 'Back to list',
  'Feature demos', 'Demo clips', // [remix] the Feature demos dialog's title and its list landmark (the clip buttons inside play their own help)
  'Edit workspace', 'File not found — source file has been moved or deleted', 'Add overlay', 'Pack URL', 'Expected SHA-256 (optional)', 'Click to select',
]);

// [remix] Areas added to the hover-help system later. Each button / field with a written label (title, aria-label, data-help, placeholder or
// button text) must resolve to a card. Names that only describe content, not an action, are listed in NOT_CONTROLS above.
const NEW_AREAS = ['analytics', 'publish', 'leads', 'llm', 'director', 'elements', 'settings', 'create', 'sets', 'assistant'];
const REPO = path.resolve(__dirname, '..', '..', '..');
// Controls known to have no card yet. Shrink this list; do not grow it.
const KNOWN_GAPS = new Set<string>([]);

describe('hover help coverage', () => {
  it('every labelled control in the newer areas has a help card', () => {
    const missing: string[] = [];
    for (const area of NEW_AREAS) {
      for (const f of walk(path.join(ROOT, area)) as string[]) {
        for (const c of controls(f, fs.readFileSync(f, 'utf8'), REPO) as Array<{ file: string; line: number; label: string }>) {
          if (c.label && !NOT_CONTROLS.has(c.label) && !resolveHelp(c.label) && !KNOWN_GAPS.has(`${c.file}: ${c.label}`)) missing.push(`${c.file}:${c.line} ${c.label}`);
        }
      }
    }
    expect(missing).toEqual([]);
  });

  it('plain-JS panels: every static data-help names a card', () => {
    const LIB = path.resolve(__dirname, '..', '..', 'lib');
    const files = ['editor/projectLibrary/projectTabs.js', 'editor/projectLibrary/analytics/SmartVideoAnalytics.tsx', 'editor/projectLibrary/analytics/HeatmapsSection.jsx',
      'editor/projectLibrary/analytics/AnalyticsTabView.jsx', 'editor/projectLibrary/analytics/LivePreview.jsx', 'editor/publish/sharePanel.js', 'push/pushCard.js'];
    const missing: string[] = [];
    for (const f of files) for (const m of fs.readFileSync(path.join(LIB, f), 'utf8').matchAll(/\bdata-help="([^"{}$]+)"/g)) if (!resolveHelp(m[1])) missing.push(`${f}: ${m[1]}`);
    expect(missing).toEqual([]);
  });

  it('every demo clip a help card points at exists in the clip list', () => {
    const ids = new Set((JSON.parse(fs.readFileSync(path.join(REPO, 'src/data/timelineClips.json'), 'utf8')).clips as Array<{ id: string }>).map((c) => c.id));
    expect(Object.entries(HELP).filter(([, h]) => h.video && !ids.has(h.video)).map(([k, h]) => `${k} -> ${h.video}`)).toEqual([]);
  });

  it('every entry is complete (name, summary, definition, steps)', () => {
    for (const [key, h] of Object.entries(HELP)) {
      expect(h.name, key).toBeTruthy();
      expect(h.summary.length, key).toBeGreaterThan(8);
      expect(h.what.length, key).toBeGreaterThan(20);
      expect(h.how.length, key).toBeGreaterThan(0);
    }
  });

  it('every static control label in the editor resolves to help', () => {
    const missing = labels().filter((l) => !NOT_CONTROLS.has(l.label) && !resolveHelp(l.label));
    expect(missing.map((m) => `${m.file}: ${m.label}`)).toEqual([]);
  });

  it('handles a shortcut suffix and state-dependent labels', () => {
    expect(resolveHelp('Blade Tool (B)')?.shortcut).toBe('B');
    expect(resolveHelp('Snap ON (S)')?.name).toBe('Snap');
    expect(resolveHelp('Snap OFF (S)')?.name).toBe('Snap');
    expect(resolveHelp('Gain +0.0dB')?.name).toBe('Clip gain');
    expect(resolveHelp('Something nobody wrote help for')).toBeNull();
  });
});
