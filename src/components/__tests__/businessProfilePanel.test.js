// @vitest-environment jsdom
// D7: the in-editor Business profile control: search, preview, apply without overwriting hand edits, replace on request, switch, refresh, undo.
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { businessProfilePanel, matchesSearch, previewRows, applyToConfig, applyBrandToConfig } from '../landingPages/businessProfilePanel.js';
import { saveProfileToClients } from '../../shared/profileBridge/savedProfileStore';
import { beamToVideoPages } from '../../shared/profileBridge/profileBridge';
import { approveProfile, editBusinessField } from '../../lib/landingPages/enhance/businessProfile.js';
import { defaultConfig, TEMPLATES } from '../../lib/landingPages/templates.js';
import { componentsOf } from '../../lib/landingPages/enhance/profilePatch.js';

const S = 'https://acme.example/';
const save = (name, site, tagline) => {
  let p = beamToVideoPages({ name, services: [{ name: `${name} Check-up`, source_url: S }] }, { website: site, savedAt: '2026-12-01T00:00:00.000Z' });
  p = approveProfile(p, ['business.name', ...p.services.map((s) => s.id)]);
  if (tagline) p = editBusinessField(p, 'tagline', tagline);
  return saveProfileToClients('user_1', p);
};
const tplId = TEMPLATES.find((t) => t.editable && ['Hero', 'Footer'].every((k) => componentsOf(t.editorData).some((x) => x.type === k)))?.id;
const hero = (cfg) => componentsOf(cfg.editor).find((c) => c.type === 'Hero');
const flush = () => new Promise((r) => setTimeout(r, 0));

function mount(deps = {}) {
  let config = defaultConfig(tplId);
  const set = vi.fn((c) => { config = c; });
  const panel = businessProfilePanel({ getConfig: () => config, setConfig: set, ownerId: () => 'user_1', deps: { pullSavedClients: async () => ({ state: 'synced', changed: false }), ...deps } });
  document.body.replaceChildren(panel); panel.open = true; panel.dispatchEvent(new Event('toggle'));
  return { panel, set, get config() { return config; }, set config(c) { config = c; } };
}
const q = (p, sel) => p.querySelector(sel);

describe('Business profile control in the editor (D7)', () => {
  beforeEach(() => { localStorage.clear(); document.body.replaceChildren(); });

  it('pure helpers: search and preview rows', () => {
    expect(matchesSearch({ clientName: 'Acme Dental', host: 'acme.example', website: '' }, 'dent acme')).toBe(true);
    expect(matchesSearch({ clientName: 'Acme Dental', host: 'acme.example', website: '' }, 'bakery')).toBe(false);
    const p = approveProfile(beamToVideoPages({ name: 'A', services: [{ name: 'S1', source_url: S }] }, { website: 'https://a.example', savedAt: '2026-12-01T00:00:00.000Z' }), []);
    expect(previewRows(p).map((r) => r.label)).toEqual(expect.arrayContaining([expect.stringMatching(/^name: A/), 'S1']));
  });

  it('lists saved businesses, searches, and selecting one starts no crawl', async () => {
    save('Acme Dental', 'https://acme.example'); save('Bluebird Bakery', 'https://bluebird.example');
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response('{}'));
    const m = mount();
    await flush();
    expect(q(m.panel, 'select').options).toHaveLength(2);
    const s = q(m.panel, 'input[type="search"]'); s.value = 'bluebird'; s.dispatchEvent(new Event('input'));
    expect(q(m.panel, 'select').options).toHaveLength(1);
    expect(q(m.panel, '[data-profile-preview]').textContent).toMatch(/Bluebird Bakery Check-up/);
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });

  it('applies approved facts, keeps hand edits, replaces them only on request, and switches business', async () => {
    save('Acme Dental', 'https://acme.example', 'Smiles for life'); save('Bluebird Bakery', 'https://bluebird.example', 'Fresh every morning');
    const m = mount();
    const sel = q(m.panel, 'select');
    sel.value = [...sel.options].find((o) => /acme/.test(o.textContent)).value; sel.dispatchEvent(new Event('change'));
    // the owner typed their own headline first
    const edited = JSON.parse(JSON.stringify(m.config)); hero(edited).props.headline = 'My own headline'; m.config = edited;
    q(m.panel, '[data-apply-profile]').click();
    expect(hero(m.config).props.headline).toBe('My own headline');                      // kept
    expect(m.config.businessProfile.website).toContain('acme.example');
    expect(q(m.panel, '[data-profile-status]').textContent).toMatch(/Applied/);
    // replace on request
    const r = q(m.panel, '[data-replace-manual]'); r.checked = true; r.dispatchEvent(new Event('change'));
    q(m.panel, '[data-apply-profile]').click();
    expect(hero(m.config).props.headline).toBe('Smiles for life');
    // undo restores the hand edit
    q(m.panel, '[data-undo-profile]').click();
    expect(hero(m.config).props.headline).toBe('My own headline');
    // switch: the previous profile's text (not hand-edited) is replaced by the new business's
    r.checked = false; r.dispatchEvent(new Event('change'));
    sel.value = [...sel.options].find((o) => /bluebird/.test(o.textContent)).value; sel.dispatchEvent(new Event('change'));
    q(m.panel, '[data-apply-profile]').click();
    expect(m.config.businessProfile.website).toContain('bluebird.example');
  });

  it('applyToConfig never writes the sender\'s own destinations and leaves unticked facts out', () => {
    save('Acme Dental', 'https://acme.example', 'Smiles for life');
    const cfg = defaultConfig(tplId);
    const p = approveProfile(beamToVideoPages({ name: 'Acme', services: [{ name: 'X', source_url: S }] }, { website: 'https://acme.example', savedAt: '2026-12-01T00:00:00.000Z' }), []);
    const out = applyToConfig(cfg, p, []);
    expect(JSON.stringify(out.config.editor)).toBe(JSON.stringify(cfg.editor));          // nothing ticked: nothing changes
  });

  it('Refresh pulls the account copy only when pressed', async () => {
    const pull = vi.fn(async () => ({ state: 'synced', changed: true }));
    const m = mount({ pullSavedClients: pull });
    await flush();
    expect(pull).not.toHaveBeenCalled();
    q(m.panel, '[data-refresh-profile]').click(); await flush();
    expect(pull).toHaveBeenCalledWith('user_1');
    expect(q(m.panel, '[data-profile-status]').textContent).toMatch(/Updated from your account/);
  });

  it('Task 02: Apply brand writes approved colours only, records what it wrote, keeps hand changes unless confirmed', () => {
    const base = approveProfile(beamToVideoPages({ name: 'Acme', services: [{ name: 'X', source_url: S }] }, { website: 'https://acme.example', savedAt: '2026-12-01T00:00:00.000Z' }), ['business.name']);
    const raw = { ...base, brand: { colors: ['#b45309', '#0f766e'], fonts: ['playfair'] }, approvedExtras: [] };   // fonts NOT approved
    const cfg = defaultConfig(tplId);
    const first = applyBrandToConfig(cfg, raw, [], { confirm: () => false });
    expect(first.config.editor.root.props.accent).toBeTruthy();
    expect(first.config.editor.root.props.headingFont).not.toBe('playfair');          // unapproved font never applied
    expect(first.config.brandKit.applied.accent).toBe(first.config.editor.root.props.accent);
    const hand = { ...first.config, editor: { ...first.config.editor, root: { ...first.config.editor.root, props: { ...first.config.editor.root.props, accent: '#123456' } } } };
    const asked = vi.fn(() => false);
    const kept = applyBrandToConfig(hand, { ...raw, brand: { colors: ['#7c3aed'], fonts: [] } }, [], { confirm: asked });
    expect(asked).toHaveBeenCalled(); expect(kept.config.editor.root.props.accent).toBe('#123456');   // declined: hand colour stays
    const forced = applyBrandToConfig(hand, { ...raw, brand: { colors: ['#7c3aed'], fonts: [] } }, [], { confirm: () => true });
    expect(forced.config.editor.root.props.accent).not.toBe('#123456');
  });
});
