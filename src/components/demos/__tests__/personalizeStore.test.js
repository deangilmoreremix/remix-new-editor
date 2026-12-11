import { describe, it, expect } from 'vitest';
import { createPersonalizeStore } from '../personalizeStore.js';

const fresh = () => createPersonalizeStore({ load: () => ({ inputs: { firstName: 'Alex', company: 'Acme Co', title: 'Founder', painPoint: 'Cut your editing time in half' }, sample: true, brand: {}, website: '', enabled: null, view: 'after', splitPos: 50, approved: false, approvedSnapshot: '' }), save: () => {} });

describe('first real input', () => {
  it('starts from a blank form instead of mixing with the sample data', () => {
    const s = fresh();
    s.setInput('firstName', 'Dana');
    expect(s.get().inputs).toEqual({ firstName: 'Dana', company: '', title: '', painPoint: '' });
  });
  it('also when opening the panel already switched the preview on', () => {
    const s = fresh();
    s.enable();
    s.setInput('firstName', 'Dana');
    expect(s.get().inputs.company).toBe('');
  });
  it('keeps what the visitor typed afterwards', () => {
    const s = fresh();
    s.setInput('firstName', 'Dana');
    s.setInput('company', 'Globex');
    expect(s.get().inputs).toMatchObject({ firstName: 'Dana', company: 'Globex' });
  });
  it('auto-fill also starts blank, and Use sample data still fills the sample', () => {
    const s = fresh();
    s.applyBrand({ company: 'Globex', logo: '', accent: '', palette: [], photos: [{ url: 'https://globex.com/a.jpg', kind: 'photo' }] });
    expect(s.get().inputs).toMatchObject({ firstName: '', company: 'Globex' });
    expect(s.get().brand.photos).toEqual([{ url: 'https://globex.com/a.jpg', kind: 'photo' }]);
    s.useSample();
    expect(s.get().brand.photos).toEqual([]);
    expect(s.get().inputs.company).toBe('Acme Co');
  });
});

describe('website lookup tokens', () => {
  it('a newer lookup, a new website or Clear makes an older lookup stale', () => {
    const s = fresh();
    const first = s.beginLookup();
    expect(s.epoch()).toBe(first);
    const second = s.beginLookup();
    expect(s.epoch()).not.toBe(first);
    expect(s.epoch()).toBe(second);
    s.setWebsite('globex.com');
    expect(s.epoch()).not.toBe(second);
    const third = s.beginLookup();
    s.clear();
    expect(s.epoch()).not.toBe(third);
  });
});

describe('sample provenance', () => {
  it('keeps details the visitor typed even when they equal the sample values', () => {
    const s = fresh();
    for (const [k, v] of Object.entries({ firstName: 'Alex', company: 'Acme Co', title: 'Founder', painPoint: 'Cut your editing time in half' })) s.setInput(k, v);
    s.setInput('company', 'Acme Co 2');
    expect(s.get().inputs).toMatchObject({ firstName: 'Alex', title: 'Founder', painPoint: 'Cut your editing time in half', company: 'Acme Co 2' });
  });
});
