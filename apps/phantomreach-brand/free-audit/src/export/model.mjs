// What every export (Word, PowerPoint, Excel) says, worked out once from the audit report so the three files agree. Text from the audited site is
// cut to a sensible length; nothing here is HTML, and the file formats treat it as plain text.
const cut = (s, n) => { const t = String(s == null ? '' : s).replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };
const name = (c) => c.title.replace(/\s*\(.*\)$/, '');

/** The things an agency hands to a client, from a finished report. */
export function exportModel(report) {
  const s = report.summary || { headline: '', strengths: [], weaknesses: [], quickWins: [], opportunities: [], proposal: [], narrative: null };
  const fp = (report.categories.find((c) => c.id === 'footprint') || {}).data || {};
  const scored = report.categories.filter((c) => c.score !== null).sort((a, b) => a.score - b.score);
  return {
    host: cut(report.host, 120),
    url: cut(report.finalUrl || report.url, 300),
    date: new Date(report.startedAt || Date.now()).toISOString().slice(0, 10),
    overall: report.overall,
    grade: report.grade,
    partial: Boolean(report.partial),
    // Said the same way in every file: a score that leaves out checks the browser could not run must not look complete.
    provisionalNote: report.partial ? `${(Array.isArray(report.missing) ? report.missing : []).map((x) => cut(x && x.title, 60)).filter(Boolean).join(' and ') || 'Some checks'} could not be measured, so this score covers the other checks only.` : '',
    counts: report.counts || { fail: 0, warn: 0 },
    headline: cut(s.headline, 600),
    narrative: s.narrative && s.narrative.text ? String(s.narrative.text).slice(0, 2000) : '',
    narrativeSource: s.narrative && s.narrative.source ? cut(s.narrative.source, 80) : '',
    strengths: s.strengths.map((x) => ({ title: cut(x.title, 80), score: x.score })),
    weaknesses: s.weaknesses.map((x) => ({ title: cut(x.title, 80), score: x.score })),
    quickWins: s.quickWins.map((x) => ({ area: cut(x.category, 80), fix: cut(x.fix, 300) })),
    opportunities: s.opportunities.map((x) => ({ service: cut(x.service, 100), pitch: cut(x.pitch, 300), evidence: cut(x.evidence || '', 300), priority: x.priority })),
    proposal: s.proposal.map((x) => cut(x, 400)),
    fixes: (report.priorityFixes || []).slice(0, 12).map((f) => ({ area: cut(f.categoryTitle, 80), impact: f.impact, text: cut(f.text, 400), fix: cut(f.fix || '', 400) })),
    areas: scored.map((c) => ({ title: cut(name(c), 80), score: c.score, grade: c.grade })),
    checks: report.categories.map((c) => ({ title: cut(c.title, 100), score: c.score, grade: c.grade, findings: c.findings.map((f) => ({ severity: f.severity, text: cut(f.text, 500), fix: cut(f.fix || '', 400) })) })),
    competitors: (fp.competitors || []).slice(0, 8).map((c) => ({ name: cut(c.name, 100), distanceM: c.distanceM === undefined ? null : c.distanceM, website: cut(c.website || '', 120) })),
    competitorKind: cut(fp.kind || 'competitors', 60),
    notes: (report.notes || []).slice(0, 6).map((n) => cut(n, 400)),
  };
}

export const distanceText = (m) => (m === null || m === undefined ? '–' : m < 1000 ? `${m} m` : `${(m / 1000).toFixed(1)} km`);
export const FOLD_IMAGES = ['annotated-desktop-fold.jpg', 'desktop-fold.jpg', 'annotated-mobile-fold.jpg', 'mobile-fold.jpg'];
export const BRAND = { lime: 'D9FF00', dark: '050505', card: '141414', line: '27272A', text: 'FAFAFA', muted: 'A1A1AA', good: '22C55E', ok: 'F59E0B', bad: 'EF4444' };
export const toneColor = (n) => (n === null || n === undefined ? BRAND.muted : n >= 80 ? BRAND.good : n >= 55 ? BRAND.ok : BRAND.bad);
