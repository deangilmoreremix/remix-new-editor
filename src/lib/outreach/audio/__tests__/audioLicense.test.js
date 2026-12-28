import { describe, it, expect } from 'vitest';
import { licenceAllowed, licenseRecord, normalizeLicense, creditsFor, attributionSummary, modificationNote, uploadedLicense } from '../../../../lib/outreach/audio/audioLicense.js';

describe('audio licences (unit)', () => {
  it('allows only CC0, public domain and CC BY by default; BY-SA only when asked', () => {
    for (const l of ['cc0', 'pdm', 'by']) expect(licenceAllowed(l, '4.0')).toBe(true);
    expect(licenceAllowed('by-sa', '4.0')).toBe(false);
    expect(licenceAllowed('by-sa', '4.0', { allowShareAlike: true })).toBe(true);
    for (const l of ['by-nc', 'by-nd', 'by-nc-sa', 'by-nc-nd', 'sampling+', '', 'all rights reserved']) expect(licenceAllowed(l, '3.0', { allowShareAlike: true }), l).toBe(false);
  });
  it('stores creator, title, source, licence name and link, credit text and a modification note', () => {
    const r = licenseRecord({ name: 'Rain', creator: 'Ann', provider: 'openverse', origin: 'jamendo', landingUrl: 'https://example.org/rain', license: { code: 'by', version: '4.0', url: '' } }, { modification: 'Faded' });
    expect(r).toMatchObject({ kind: 'cc', code: 'by', label: 'CC BY 4.0', url: 'https://creativecommons.org/licenses/by/4.0/', creator: 'Ann', title: 'Rain', sourceUrl: 'https://example.org/rain', attributionRequired: true, modification: 'Faded' });
    expect(r.attribution).toBe('Rain by Ann, CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/), via Openverse (jamendo)');
  });
  it('needs no credit for CC0 but keeps the licence record', () => {
    const r = licenseRecord({ name: 'Tone', license: { code: 'cc0', version: '1.0' } });
    expect(r).toMatchObject({ code: 'cc0', label: 'CC0 1.0', attributionRequired: false, attribution: '' });
  });
  it('cleans a stored record: only https links, short strings, known kinds', () => {
    expect(normalizeLicense({ kind: 'cc', url: 'javascript:alert(1)', sourceUrl: 'http://x', title: 'x'.repeat(500) })).toMatchObject({ url: '', sourceUrl: '' });
    expect(normalizeLicense({ kind: 'cc', title: 'x'.repeat(500) }).title).toHaveLength(120);
    expect(normalizeLicense({ kind: 'other' })).toBeNull(); expect(normalizeLicense(null)).toBeNull();
  });
  it('writes a credits summary for the finished video: music then effects, once per asset, none for own or generated sounds', () => {
    const cc = (name, creator) => licenseRecord({ name, creator, provider: 'wikimedia', landingUrl: 'https://commons.wikimedia.org/wiki/File:x.ogg', license: { code: 'by', version: '3.0' } });
    const edit = { audio: { duck: { on: true }, music: { license: cc('Theme', 'Kay'), trimIn: 2, fadeIn: 1, loop: true }, sfx: [{ license: cc('Click', 'Lee') }, { license: cc('Click', 'Lee') }, { license: uploadedLicense('mine') }, { license: { kind: 'generated', attributionRequired: false } }] } };
    const credits = creditsFor(edit);
    expect(credits.map((c) => c.what)).toEqual(['Music', 'Sound effect']);
    const text = attributionSummary(edit);
    expect(text.split('\n')).toHaveLength(3);
    expect(text).toContain('Theme by Kay, CC BY 3.0');
    expect(text).toContain('Trimmed, faded, looped, lowered under speech, mixed with other audio.');
    expect(attributionSummary({ audio: { music: null, sfx: [] } })).toBe('');
  });
  it('describes the changes made to a track', () => {
    expect(modificationNote({})).toBe('Mixed with other audio');
    expect(modificationNote({ trimIn: 1, fadeOut: 2 })).toBe('Trimmed, faded, mixed with other audio');
  });
});
