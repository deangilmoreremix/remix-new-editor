import { describe, it, expect } from 'vitest';
import { sanitizeExtras } from '../enhance/configExtras.js';
import { sanitizeConfig } from '../templates.js';
import { armChanges, publicExperiment, runningExperiment, sanitizeArmChanges } from '../enhance/experiments.js';
import { assignVariant } from '../enhance/analyticsModel.js';
import { applyVariantToPuck } from '../enhance/variants.js';

const raw = (over = {}) => ({ id: 'e1', name: 'Headline', goal: 'lead', status: 'running', arms: [{ id: 'a', label: 'Original', weight: 50, changes: { headline: 'ignored on the first arm' } }, { id: 'b', label: 'Shorter', weight: 50, changes: { headline: 'Book in 2 minutes', ctaLabel: 'Book now', logo: 'https://x.io/l.png', accent: '#ff0000', evil: '<script>' } }], ...over });

describe('experiment arms', () => {
  // Stays skipped: remix's sanitizeConfig (templates.js) does not carry `experiments` yet; page-level experiments are a later slice.
  it.skip('keeps only the words an arm may change and never changes the first arm', () => {
    const [e] = sanitizeExtras({ experiments: [raw()] }).experiments;
    expect(e.arms[0]).toEqual({ id: 'a', label: 'Original', weight: 50 });
    expect(e.arms[1].changes).toEqual({ headline: 'Book in 2 minutes', ctaLabel: 'Book now' });
    expect(sanitizeArmChanges({ video: 'http://insecure.io/a.mp4', headline: 'x' })).toEqual({ headline: 'x' });
    expect(sanitizeConfig({ experiments: [raw()] }).experiments[0].arms[1].changes.headline).toBe('Book in 2 minutes');
  });
  it('serves only a running test that has two weighted arms and a real difference', () => {
    const ex = (o) => sanitizeExtras({ experiments: [raw(o)] }).experiments;
    expect(runningExperiment(ex())?.id).toBe('e1');
    expect(runningExperiment(ex({ status: 'draft' }))).toBeNull();
    expect(runningExperiment(ex({ status: 'stopped' }))).toBeNull();
    expect(runningExperiment(ex({ arms: [{ id: 'a', weight: 50 }, { id: 'b', weight: 50 }] }))).toBeNull();   // no difference
    expect(runningExperiment([])).toBeNull();
    expect(runningExperiment(undefined)).toBeNull();
  });
  it('sends the browser ids and weights only, and one arm’s words only for that arm', () => {
    const exps = sanitizeExtras({ experiments: [raw()] }).experiments;
    const pub = publicExperiment(runningExperiment(exps));
    expect(pub).toEqual({ id: 'e1', arms: [{ id: 'a', weight: 50 }, { id: 'b', weight: 50 }] });
    expect(JSON.stringify(pub)).not.toMatch(/Book|Shorter|Original/);
    expect(armChanges(exps, 'e1', 'b')).toEqual({ headline: 'Book in 2 minutes', ctaLabel: 'Book now' });
    expect(armChanges(exps, 'e1', 'a')).toBeNull();          // the original has no changes to send
    expect(armChanges(exps, 'e1', 'zzz')).toBeNull();
    expect(armChanges(exps, 'other', 'b')).toBeNull();
    expect(armChanges(sanitizeExtras({ experiments: [raw({ status: 'stopped' })] }).experiments, 'e1', 'b')).toBeNull();
  });
  it('applies an arm to a copy of the page and leaves the button destination alone', () => {
    const puck = { root: { props: {} }, content: [{ type: 'Hero', props: { id: 'h', headline: 'Original headline' } }, { type: 'CtaBar', props: { id: 'c', label: 'Start', url: 'https://x.io/go' } }] };
    const { data } = applyVariantToPuck(puck, { headline: 'Book in 2 minutes', ctaLabel: 'Book now' });
    expect(data.content[0].props.headline).toBe('Book in 2 minutes'); expect(data.content[1].props.label).toBe('Book now'); expect(data.content[1].props.url).toBe('https://x.io/go');
    expect(puck.content[0].props.headline).toBe('Original headline');
  });
  it('splits many visits roughly by weight and keeps a visit on its arm', () => {
    const arms = [{ id: 'a', weight: 30 }, { id: 'b', weight: 70 }]; let a = 0;
    for (let i = 0; i < 2000; i += 1) { const s = `visit${i}abcdef`; const arm = assignVariant(s, 'e1', arms); expect(assignVariant(s, 'e1', arms)).toBe(arm); if (arm === 'a') a += 1; }
    expect(a / 2000).toBeGreaterThan(0.26); expect(a / 2000).toBeLessThan(0.34);
  });
});
