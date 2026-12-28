// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { createSavedProfilePicker, saveMessage } from '../discovery/savedProfilePicker.js';
import { createClient, loadClients } from '../../../features/personalization/shared/personalization/clientProfile';
import { saveProfileToClients } from '../../../shared/profileBridge/savedProfileStore';
import { beamToVideoPages } from '../../../shared/profileBridge/profileBridge';
import { VP_TIPS } from '../tooltipCopy.js';

const S = 'https://acme.example/about';
const beam = { name: 'Acme Dental', category: 'Dentist', address: '1 Main St', phone: { value: '+44 161 000 0000', source_url: S }, about_text: 'Family dentists.', about_source_url: S, services: [{ name: 'Check-up', source_url: S }] };
const vp = () => beamToVideoPages(beam, { website: 'https://www.acme.example', savedAt: '2026-12-01T00:00:00.000Z' });
const flush = () => new Promise((r) => setTimeout(r, 0));
const deps = { pullSavedClients: async () => ({ state: 'offline', changed: false }), mirrorToAccount: async () => true };

describe('saved profile picker (VP-012)', () => {
  beforeEach(() => { localStorage.clear(); });

  it('offers nothing when signed out or when nothing is saved', async () => {
    const a = createSavedProfilePicker({ ownerId: null, deps });
    const b = createSavedProfilePicker({ ownerId: 'user_1', deps });
    await flush();
    expect(a.el.hidden).toBe(true); expect(b.el.hidden).toBe(true);
  });

  it('lists only this owner saved business and hands it over as a profile to review', async () => {
    const r = saveProfileToClients('user_1', vp());
    expect(r.ok).toBe(true);
    const used = vi.fn();
    const p = createSavedProfilePicker({ ownerId: 'user_1', onUse: used, deps });
    await flush();
    expect(p.el.hidden).toBe(false);
    expect(p.el.querySelector('option').textContent).toContain('acme.example');
    [...p.el.querySelectorAll('button')].find((b) => b.textContent === 'Use saved profile').click();
    expect(used).toHaveBeenCalledTimes(1);
    expect(used.mock.calls[0][0].website).toContain('acme.example');
    expect(used.mock.calls[0][1]).toMatch(/Check it and approve/);
    const other = createSavedProfilePicker({ ownerId: 'user_2', deps });
    await flush();
    expect(other.el.hidden).toBe(true);
  });

  it('Save to my clients writes only when pressed, and mirrors to the account', async () => {
    const mirror = vi.fn(async () => true);
    const p = createSavedProfilePicker({ ownerId: 'user_1', deps: { ...deps, mirrorToAccount: mirror } });
    p.saveBar.bindProfile(() => vp());
    expect(loadClients()).toHaveLength(0);
    [...p.saveBar.querySelectorAll('button')].find((b) => b.textContent === 'Save to my clients').click();
    expect(loadClients()).toHaveLength(1);
    expect(p.saveBar.textContent).toMatch(/Saved to your clients/);
    expect(mirror).toHaveBeenCalled();
  });

  it('messages are plain and every control has a tip', () => {
    expect(saveMessage({ ok: false, reason: 'no-user' })).toMatch(/Sign in/);
    expect(saveMessage({ ok: false, reason: 'conflict' })).toMatch(/nothing was changed/);
    expect(VP_TIPS.savedProfilePicker.text.length).toBeGreaterThan(20);
    expect(VP_TIPS.saveToClients.text.length).toBeGreaterThan(20);
  });
});
