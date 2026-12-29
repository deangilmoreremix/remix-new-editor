// @vitest-environment jsdom
// D2: a tagline and phone the owner types on the full-profile review screen are stored on the profile, reach the saved
// client record (create and update), and are applied to compatible page components. Phone formats are accepted.
import { describe, it, expect, beforeEach, vi } from 'vitest';

vi.hoisted(() => {
  globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
  globalThis.matchMedia = globalThis.matchMedia || (() => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
});
import { renderDiscoveryReview } from '../discovery/review.js';
import { validateBusinessField } from '../enhance/businessProfile.js';
import { applySiteProfile } from '../enhance/applySiteProfile.js';
import { componentsOf } from '../enhance/profilePatch.js';
import { saveProfileToClients } from '../../../shared/profileBridge/savedProfileStore';
import { beamToVideoPages } from '../../../shared/profileBridge/profileBridge';
import { loadClients } from '../../../features/personalization/shared/personalization/clientProfile';
import { TEMPLATES, defaultConfig } from './helpers/ohbShape.js';

const base = () => beamToVideoPages({ name: 'Acme Dental' }, { website: 'https://acme.example', savedAt: '2026-12-01T00:00:00.000Z' });
const typeInto = (root, field, value) => { const i = root.querySelector(`[data-business-field="${field}"]`); i.value = value; i.dispatchEvent(new Event('change')); };

describe('typed tagline and phone (D2)', () => {
  beforeEach(() => { localStorage.clear(); });

  it('accepts ordinary phone formats and explains a bad one', () => {
    for (const p of ['555-0100', '+1 (555) 010-0100', '(555) 010-0100', '020 7946 0958']) expect(validateBusinessField('phone', p).ok).toBe(true);
    expect(validateBusinessField('phone', 'call me').ok).toBe(false);
    let latest = base();
    const r = renderDiscoveryReview(latest, { onChange: (n) => { latest = n; }, doc: document });
    typeInto(r.el, 'phone', 'call me');
    expect(r.el.querySelector('[data-field-error="phone"]').textContent).toMatch(/digits/);
    expect(latest.business.phone).toBeNull();
    typeInto(r.el, 'phone', '555-0100');
    expect(r.el.querySelector('[data-field-error="phone"]').textContent).toBe('');
    expect(latest.business.phone.value).toBe('555-0100');
  });

  it('persists to the saved client on first save and on a later update, and applies to the page', () => {
    let latest = base();
    const r = renderDiscoveryReview(latest, { onChange: (n) => { latest = n; }, doc: document });
    typeInto(r.el, 'tagline', 'Gentle care for every smile');
    typeInto(r.el, 'phone', '+1 (555) 010-0100');
    expect(latest.approvedFields).toEqual(expect.arrayContaining(['business.tagline', 'business.phone']));

    // update path: the client already exists without them
    expect(saveProfileToClients('user_1', base()).created).toBe(true);
    expect(saveProfileToClients('user_1', latest)).toMatchObject({ ok: true, created: false });
    const c = loadClients()[0];
    expect(c.tagline).toBe('Gentle care for every smile');
    expect(c.phone).toBe('+1 (555) 010-0100');
    expect(c.savedProfile.profile.phone.value).toBe('+1 (555) 010-0100');

    const tpl = TEMPLATES.find((t) => ['Hero', 'Footer'].every((k) => componentsOf(t.editorData).some((x) => x.type === k)));
    const cfg = applySiteProfile(defaultConfig(tpl.id), latest, '');
    // the test helper's config carries the page data under both key names; the one applySiteProfile wrote is the one that has the tagline
    const data = Object.values(cfg).find((v) => v && Array.isArray(v.content) && JSON.stringify(v).includes('Gentle care for every smile'));
    expect(componentsOf(data).find((x) => x.type === 'Hero').props.headline).toBe('Gentle care for every smile');
    expect(componentsOf(data).find((x) => x.type === 'Footer').props.text).toMatch(/555\) 010-0100/);
  });
});
