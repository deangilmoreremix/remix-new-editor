// Task 03: the goals table drives the picker list and the ranking; the website-made-page sample gate; the owner-wording warning.
import { describe, expect, it } from 'vitest';
import { OBJECTIVE_KEYS, objectiveLabel, resolveObjective } from '../enhance/objectives.js';
import { recommendDesigns } from '../enhance/templateRecommend.js';
import { checkPage, criticalIssues } from '../enhance/qualityGate.js';
import { sanitizePublish } from '../enhance/publishing.js';
import { buildProposals, defaultSelection, componentsOf } from '../enhance/profilePatch.js';
import { normalizeDiscovery, approveProfile } from '../enhance/businessProfile.js';
import { TEMPLATES, defaultConfig, getTemplate } from '../templates.js';

const editable = TEMPLATES.filter((t) => t.editable);
const profile = () => {
  const p = normalizeDiscovery({ business_profile: { name: 'Acme Plumbing', industry: 'plumber', description: 'Local plumbers.', tagline: 'Pipes sorted', services: ['Drains'] } }, { websiteUrl: 'https://acme.example', now: '2026-12-01T10:00:00.000Z' });
  return approveProfile(p, [...Object.keys(p.business || {}).map((k) => `business.${k}`), ...(p.services || []).map((s) => s.id)]);
};

describe('goals table', () => {
  it('lists the seven required goals and keeps the old keys readable', () => {
    ['Personalized video outreach', 'Agency service presentation', 'Website audit', 'Product demonstration', 'Service promotion', 'Appointment booking', 'Business introduction'].forEach((l) => expect(OBJECTIVE_KEYS.map(objectiveLabel)).toContain(l));
    expect(resolveObjective('bookings')).toBe('booking');
    expect(resolveObjective('awareness')).toBe('intro');
    expect(resolveObjective('nonsense')).toBe('leads');
  });
  it('every goal gives three designs, deterministically, from the existing designs only', () => {
    const lists = new Set();
    OBJECTIVE_KEYS.forEach((k) => {
      const a = recommendDesigns(profile(), editable, { objective: k, videoPicked: true });
      const b = recommendDesigns(profile(), editable, { objective: k, videoPicked: true });
      expect(a.top).toHaveLength(3);
      expect(a.top.map((x) => x.id)).toEqual(b.top.map((x) => x.id));
      a.top.forEach((t) => expect(editable.some((e) => e.id === t.id)).toBe(true));
      expect(a.all).toHaveLength(editable.length);
      lists.add(a.top.map((x) => x.id).join('|'));
    });
    expect(lists.size).toBeGreaterThanOrEqual(3);
  });
});

describe('sample content on a website-made page', () => {
  const id = editable.find((t) => (t.sampleTypes || []).length)?.id;
  const cfg = defaultConfig(id, { title: 'T' });
  const gate = (publish) => checkPage({ puck: cfg.editor, page: { video_url: 'https://x.example/v.mp4', title: 'T', samplesStrict: publish?.samplesOk === false }, templateId: id });
  it('is critical only when samplesOk is false', () => {
    expect(id).toBeTruthy();
    expect(criticalIssues(gate({ samplesOk: false }).issues).some((i) => i.rule === 'sample-content')).toBe(true);
    expect(criticalIssues(gate({ samplesOk: true }).issues).some((i) => i.rule === 'sample-content')).toBe(false);
    expect(criticalIssues(gate({}).issues).some((i) => i.rule === 'sample-content')).toBe(false);
  });
  it('sanitizePublish keeps the boolean only', () => {
    expect(sanitizePublish({ samplesOk: false }).samplesOk).toBe(false);
    expect(sanitizePublish({ samplesOk: true }).samplesOk).toBe(true);
    expect('samplesOk' in sanitizePublish({ samplesOk: 'yes' })).toBe(false);
  });
});

describe('profile refresh keeps the owner wording unticked', () => {
  it('warns and does not default-tick a headline changed from the design', () => {
    const t = getTemplate('editable-leadiq');
    const data = JSON.parse(JSON.stringify(t.editorData));
    const hero = componentsOf(data).find((c) => c.type === 'Hero');
    hero.props.headline = 'Our own words';
    const r = buildProposals(profile(), data, { original: t.editorData });
    const p = r.proposals.find((x) => x.path === `${hero.props.id}#headline`);
    expect(p, 'a headline proposal exists').toBeTruthy();
    { expect(p.warnings.join(' ')).toContain('You changed these words'); expect(defaultSelection(r.proposals)).not.toContain(p.id); }
    const plain = buildProposals(profile(), JSON.parse(JSON.stringify(t.editorData)), { original: t.editorData });
    plain.proposals.filter((x) => x.group === 'copy').forEach((x) => expect(x.warnings.join(' ')).not.toContain('You changed these words'));
  });
});
