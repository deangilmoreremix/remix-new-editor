// [remix] The assistant's personalization tools: contacts, gaps and previewing, through the same service the panel uses.
import { describe, it, expect, beforeEach } from 'vitest';
import { createMcpHandlers } from '@cinegen/lib/mcp/handlers';
import { TOOL_NAMES } from '../../vendor-mcp/tool-catalog.mjs';
// @ts-expect-error plain JS
import { createContactSync } from '../../../lib/editor/personalize/clientSync.js';
// @ts-expect-error plain JS
import * as store from '../../../lib/contactStore.js';

const logo = { id: 'logo-1', role: 'logo', name: 'Acme logo', url: 'https://x.test/logo.png', source: 'url' };
const host = () => ({
  getState: () => ({
    nodes: [], edges: [], spaces: [], activeSpaceId: '', elements: [], assets: [], timelines: [{ id: 't1', name: 'T', tracks: [], clips: [], duration: 10, transitions: [], markers: [] }], activeTimelineId: 't1',
    director: {}, overlays: [{ id: 'o1', type: 'overlay-personalized-image', name: 'Logo', start: 0, end: 5, addon: { src: '{{logoUrl}}', geometry: { left: 70, top: 5, width: 20, height: 14 } } }],
  }),
  dispatch: () => {}, runNode: () => {},
}) as never;

describe('personalization tools', () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem('smartvideo_clients', JSON.stringify({ a: { id: 'a', name: 'Ann Lee', businessName: 'Acme' }, b: { id: 'b', name: 'Raj Rao', businessName: 'Raj Roofing' } }));
    localStorage.setItem('smartvideo_client_assets', JSON.stringify({ a: { logos: [logo], primaryLogo: logo, identities: [], products: [], brandReferences: [] } }));
    createContactSync({ store }).sync();
  });
  it('is in the catalog and has a handler for every tool', () => {
    const h = createMcpHandlers(host());
    ['cinegen_personalization_status', 'cinegen_list_contact_images', 'cinegen_set_preview_contact', 'cinegen_remove_contact_image_background', 'cinegen_set_contact_image', 'cinegen_prepare_contact_images'].forEach((n) => {
      expect(TOOL_NAMES.has(n)).toBe(true);
      expect(typeof h[n]).toBe('function');
    });
  });
  it('reports who is missing the logo the video uses', async () => {
    const out = (await createMcpHandlers(host()).cinegen_personalization_status({})) as { contacts: Array<{ id: string }>; imageTokensUsed: string[]; readiness: { items: Array<{ message: string }> } };
    expect(out.contacts.map((c) => c.id).sort()).toEqual(['a', 'b']);
    expect(out.imageTokensUsed).toEqual(['logoUrl']);
    expect(out.readiness.items.some((i) => /Raj Rao/.test(i.message) && /logo/i.test(i.message))).toBe(true);
    expect(out.readiness.items.some((i) => /Ann Lee/.test(i.message) && /logo/i.test(i.message))).toBe(false);
  });
  it('lists a contact\'s images, previews as them, and refuses an unknown contact', async () => {
    const h = createMcpHandlers(host());
    const imgs = (await h.cinegen_list_contact_images({ contactId: 'a' })) as { images: Array<{ id: string; transparent: boolean }> };
    expect(imgs.images).toEqual([expect.objectContaining({ id: 'logo-1', transparent: false })]);
    expect(await h.cinegen_set_preview_contact({ contactId: 'b' })).toEqual({ previewing: 'b' });
    expect(store.getSelectedContactId()).toBe('b');
    await expect(h.cinegen_list_contact_images({ contactId: 'nope' })).rejects.toThrow(/No contact/);
    await expect(h.cinegen_remove_contact_image_background({ contactId: 'a', imageId: 'missing' })).rejects.toThrow(/No such saved image/);
  });
  it('fixes a missing logo from a URL the user gave, and refuses unsafe ones', async () => {
    const h = createMcpHandlers(host());
    await expect(h.cinegen_set_contact_image({ contactId: 'b', kind: 'logo', url: '/Users/me/logo.png' })).rejects.toThrow(/https/);
    await expect(h.cinegen_set_contact_image({ contactId: 'b', kind: 'banner', url: 'https://x.test/a.png' })).rejects.toThrow(/kind/);
    expect(await h.cinegen_set_contact_image({ contactId: 'b', kind: 'logo', url: 'https://x.test/raj.png' })).toMatchObject({ ok: true });
    const out = (await h.cinegen_personalization_status({})) as { readiness: { items: Array<{ message: string }> } };
    expect(out.readiness.items.some((i) => /Raj Rao/.test(i.message) && /logo/i.test(i.message))).toBe(false);
  });
});
