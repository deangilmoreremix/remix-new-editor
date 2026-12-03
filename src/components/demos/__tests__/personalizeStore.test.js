import { describe, it, expect } from 'vitest';
import { createPersonalizeStore } from '../personalizeStore.js';

const fresh = () => createPersonalizeStore({ load: () => ({ inputs: { firstName: 'Alex', company: 'Acme Co', title: 'Founder', painPoint: 'Cut your editing time in half' }, brand: {}, website: '', enabled: null, view: 'after', splitPos: 50, approved: false, approvedSnapshot: '' }), save: () => {} });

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
    s.applyBrand({ company: 'Globex', logo: '', accent: '', palette: [] });
    expect(s.get().inputs).toMatchObject({ firstName: '', company: 'Globex' });
    s.useSample();
    expect(s.get().inputs.company).toBe('Acme Co');
  });
});
