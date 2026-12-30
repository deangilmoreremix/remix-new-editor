// @vitest-environment jsdom
// Task 09: the "Prepare a campaign" panel in the Personal links tab, driven in jsdom with the real campaign logic and fake network seams.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { campaignPanel, CHUNK_SIZE } from '../../../components/landingPages/campaignPanel.js';
import { batchKey } from '../enhance/campaign.js';

const memStorage = () => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), keys: () => [...m.keys()] };
};
const customer = (id, name, image = '', extra = {}) => ({ id, label: name, source: 'client', tokens: { company: name, firstname: 'Ann' }, email: '', image, business: { name }, brand: { accent: '', logoUrl: '' }, ...extra });
const contact = (id, company, extra = {}) => ({ id, fields: { firstname: 'Ann', company, ...extra } });
const tick = () => new Promise((r) => setTimeout(r, 0));
const until = async (fn, ms = 4000) => { const t = Date.now(); while (!fn()) { if (Date.now() - t > ms) throw new Error(`timed out waiting: ${document.body.textContent.slice(0, 400)}`); await tick(); } };
const text = (root) => root.textContent.replace(/\s+/g, ' ');
const button = (root, re) => [...root.querySelectorAll('button')].find((b) => re.test(b.textContent));
const click = (el) => el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
const check = (root, label, on) => { const i = root.querySelector(`input[aria-label="${label}"]`); i.checked = on; i.dispatchEvent(new Event('change', { bubbles: true })); };

let contacts; let storage;
function mount(customers, over = {}) {
  const addContacts = over.addContacts || vi.fn(async (_c, _p, rows) => { rows.forEach((r, i) => contacts.push({ id: `ct${contacts.length}-${i}`, fields: r.fields })); return []; });
  const setContactVariant = over.setContactVariant || vi.fn(async (_p, id, variant) => { const c = contacts.find((x) => x.id === id); c.fields = { ...c.fields, variant, profileRevision: 0 }; });
  const clearContactVariant = over.clearContactVariant || vi.fn(async () => {});
  const root = campaignPanel({
    page: { id: 'PageAAAA01', config: { profileRevision: 0 } }, getContacts: () => contacts, reloadContacts: async () => {}, getClient: async () => ({}),
    ownerId: 'o1', deps: { loadVideos: over.loadVideos || (async () => []), loadCustomers: async () => ({ customers }), addContacts, setContactVariant, clearContactVariant, storage, origin: 'https://x.test', download: over.download },
  });
  document.body.replaceChildren(root);
  return { root, addContacts, setContactVariant, clearContactVariant };
}
beforeEach(() => { contacts = []; storage = memStorage(); document.body.replaceChildren(); });

describe('readiness', () => {
  it('reports completeness per contact from that contact\'s own profile only, and says it is not reply likelihood', async () => {
    contacts = [contact('c1', 'Acme'), contact('c2', 'Zed')];
    const { root } = mount([customer('k1', 'Acme', 'https://img.test/acme.png'), customer('k2', 'Other', 'https://img.test/other.png')]);
    await root.ready;
    expect(text(root)).toMatch(/1 of 2 personal pages are complete/);
    expect(text(root)).toMatch(/says nothing about whether someone will reply/);
    const rows = [...root.querySelectorAll('tbody tr')].map((r) => text(r));
    const zed = rows.find((r) => r.includes('Zed'));
    expect(zed).toContain('Needs attention'); expect(zed).toContain('No business profile found'); expect(zed).not.toContain('other.png');
    expect(rows.find((r) => r.includes('Acme'))).toContain('Complete');
  });
});

describe('choosing businesses', () => {
  it('adds only the ticked businesses, each once, with the count in the button', async () => {
    const { root, addContacts } = mount(['Acme', 'Beta', 'Gamma', 'Delta'].map((n, i) => customer(`k${i}`, n, `https://img.test/${n}.png`)));
    await root.ready;
    expect(button(root, /Add 4 as contacts/)).toBeTruthy();
    check(root, 'Include Beta', false); check(root, 'Include Delta', false);
    expect(button(root, /Add 2 as contacts/)).toBeTruthy();
    click(button(root, /Add 2 as contacts/));
    await until(() => /2 of 2 added/.test(text(root)));
    expect(addContacts.mock.calls.flatMap((c) => c[2]).map((x) => x.fields.company).sort()).toEqual(['Acme', 'Gamma']);
  });
  it('Select none leaves nothing to add; Select all brings every business back', async () => {
    const { root } = mount(['Acme', 'Beta'].map((n, i) => customer(`k${i}`, n)));
    await root.ready;
    click(button(root, /^Select none$/));
    expect(button(root, /Add 0 as contacts/).disabled).toBe(true);
    click(button(root, /^Select all$/));
    expect(button(root, /Add 2 as contacts/)).toBeTruthy();
  });
  it('names businesses that share a name and fills neither page', async () => {
    contacts = [contact('c1', 'Luna Trattoria')];
    const { root } = mount([customer('k1', 'Luna Trattoria', 'https://img.test/a.png'), customer('k2', 'Luna  Trattoria', 'https://img.test/b.png')]);
    await root.ready;
    expect(root.querySelector('[role=note]').textContent).toMatch(/More than one saved business is called/);
    const row = [...root.querySelectorAll('tbody tr')].find((r) => r.textContent.includes('Luna'));
    expect(row.textContent).toContain('Needs attention'); expect(row.textContent).not.toContain('a.png');
  });
});

describe('batch of contacts', () => {
  const seven = () => Array.from({ length: 7 }, (_, i) => customer(`k${i}`, `Biz ${i}`));
  it('adds in chunks of five with real progress, cancels, then resumes', async () => {
    let release = () => {}; let first = true;
    const add = vi.fn((_c, _p, rows) => {
      const done = () => rows.forEach((r) => contacts.push({ id: `ct${contacts.length}`, fields: r.fields }));
      if (first) { first = false; return new Promise((r) => { release = () => { done(); r([]); }; }); }
      done(); return Promise.resolve([]);
    });
    const { root, addContacts } = mount(seven(), { addContacts: add });
    await root.ready;
    expect(text(root)).toMatch(/Batches hold up to 200/);
    click(button(root, /Add 7 as contacts/));
    await until(() => !!button(root, /^Cancel$/));
    click(button(root, /^Cancel$/));
    release();
    await until(() => /cancelled \(finished work is kept\)/.test(text(root)));
    expect(text(root)).toMatch(/5 of 7 added/);
    expect(addContacts).toHaveBeenCalledTimes(1); expect(addContacts.mock.calls[0][2]).toHaveLength(CHUNK_SIZE);
    expect(root.querySelector('[role=progressbar]').getAttribute('aria-valuenow')).toBe('5');
    await until(() => !!button(root, /^Resume$/));
    click(button(root, /^Resume$/));
    await until(() => /7 of 7 added/.test(text(root)));
    expect(addContacts).toHaveBeenCalledTimes(2);
    expect(contacts.map((c) => c.fields.company).sort()).toEqual(seven().map((c) => c.label).sort());   // each business once
  });
  it('retries only failed items, up to the attempt limit, keeping finished ones', async () => {
    const add = vi.fn().mockRejectedValueOnce(new Error('Server busy')).mockImplementation(async (_c, _p, rows) => { rows.forEach((r) => contacts.push({ id: `x${contacts.length}`, fields: r.fields })); return []; });
    const { root } = mount([customer('a', 'A'), customer('b', 'B')], { addContacts: add });
    await root.ready;
    click(button(root, /Add 2 as contacts/));
    await until(() => /0 of 2 added · 2 failed/.test(text(root)));
    expect(text(root).match(/Server busy/g)).toHaveLength(2);
    click(button(root, /Retry failed \(2\)/));
    await until(() => /2 of 2 added · 0 failed/.test(text(root)));
    expect(contacts).toHaveLength(2);
  });
  it('offers Resume for a batch left behind by a reload and never starts it by itself', async () => {
    const saved = { id: 'b1', pageId: 'PageAAAA01', ownerId: 'o1', createdAt: 1, state: 'running', items: [{ id: 'k0', status: 'done', attempts: 1, error: '' }, { id: 'k1', status: 'running', attempts: 1, error: '' }, { id: 'k2', status: 'queued', attempts: 0, error: '' }] };
    storage.setItem(batchKey('o1', 'PageAAAA01'), JSON.stringify(saved));
    storage.setItem(batchKey('o2', 'PageAAAA01'), JSON.stringify({ ...saved, ownerId: 'o2' }));
    const { root, addContacts } = mount(seven());
    await root.ready;
    expect(text(root)).toMatch(/1 of 3 added/); expect(text(root)).toMatch(/interrupted/);
    expect(addContacts).not.toHaveBeenCalled();
    click(button(root, /^Resume$/));
    await until(() => /3 of 3 added/.test(text(root)));
    expect(JSON.parse(storage.getItem(batchKey('o1', 'PageAAAA01'))).state).toBe('complete');
  });
  it('after a reply was lost (the server DID store the chunk) a retry adds nobody twice', async () => {
    const calls = [];
    let lose = true;
    const add = vi.fn(async (_c, _p, rows) => {
      calls.push(rows.map((r) => r.fields.company));
      rows.forEach((r) => contacts.push({ id: `s${contacts.length}`, fields: r.fields }));
      if (lose) { lose = false; throw new Error('Connection reset after the contacts were stored'); }
      return [];
    });
    const { root } = mount(seven(), { addContacts: add });
    await root.ready;
    click(button(root, /Add 7 as contacts/));
    await until(() => /· finished|failed/.test(text(root)) && !button(root, /^Cancel$/));
    if (button(root, /Retry failed/)) click(button(root, /Retry failed/));
    await until(() => /7 of 7 added · 0 failed/.test(text(root)));
    expect(contacts).toHaveLength(7);
    expect(new Set(contacts.map((c) => c.fields.company)).size).toBe(7);
  });
  it('resume after the server accepted a chunk counts those contacts as added and does not send them again', async () => {
    const cs = Array.from({ length: 12 }, (_, i) => customer(`k${i}`, `Biz ${i}`));
    contacts = cs.slice(0, 5).map((c, i) => contact(`ct${i}`, c.label));
    storage.setItem(batchKey('o1', 'PageAAAA01'), JSON.stringify({ id: 'b1', pageId: 'PageAAAA01', ownerId: 'o1', createdAt: 1, state: 'running', items: cs.map((c, i) => ({ id: c.id, status: i < 5 ? 'failed' : 'queued', attempts: i < 5 ? 1 : 0, error: i < 5 ? 'Failed to fetch' : '' })) }));
    const { root, addContacts } = mount(cs);
    await root.ready;
    click(button(root, /^Resume$/));
    await until(() => /12 of 12 added · 0 failed/.test(text(root)));
    expect(text(root)).not.toMatch(/no longer available/);
    expect(addContacts.mock.calls.flatMap((c) => c[2])).toHaveLength(7);
  });
});

describe('personal pages: approve, save, bounded concurrency, cancel, resume', () => {
  const profile = (name, i) => ({ id: `k${i}`, label: name, source: 'client', tokens: { company: name, firstname: 'Pat' }, email: '', image: `https://img.test/${i}.png`, business: { name }, brand: { accent: '#0b7285', logoUrl: `https://img.test/${i}-logo.png` },
    profile: { slogan: `${name} slogan`, products: [{ name: `${name} loaf`, price: '$5', image: '', source: 'https://x.test/p' }], services: [], offers: [{ text: `${name} 10% off`, validUntil: '2999-01-01' }], ctas: [{ url: `https://calendly.com/b${i}/30`, text: 'Book' }, { url: `https://buy.stripe.com/b${i}`, text: 'Buy' }] } });
  const thirty = () => Array.from({ length: 30 }, (_, i) => profile(`Biz${String(i + 1).padStart(2, '0')} Co`, i));
  it('saves 30 approved pages with at most 5 saves in flight, can be cancelled and resumed, and saves each business once', async () => {
    contacts = thirty().map((c, i) => contact(`c${i}`, c.label));
    let inflight = 0; let max = 0; const cancelled = false; const seen = [];
    const set = vi.fn(async (_p, id, variant) => {
      inflight += 1; max = Math.max(max, inflight); seen.push(id);
      await new Promise((r) => setTimeout(r, 15));
      inflight -= 1;
      const c = contacts.find((x) => x.id === id); c.fields = { ...c.fields, variant };
      void cancelled;
    });
    const { root } = mount(thirty(), { setContactVariant: set });
    await root.ready;
    expect(text(root)).toMatch(/30 of 30 personal pages are complete/);
    click(button(root, /Approve all ready \(30\)/));
    expect(button(root, /Save 30 approved pages/)).toBeTruthy();
    click(button(root, /Save 30 approved pages/));
    await until(() => !!button(root, /Cancel saving/));
    click(button(root, /Cancel saving/));
    await until(() => /cancelled \(saved pages are kept\)/.test(text(root)));
    const savedBefore = seen.length;
    expect(savedBefore).toBeLessThan(30);
    expect(max).toBeLessThanOrEqual(5);
    await until(() => !!button(root, /Resume saving/));
    click(button(root, /Resume saving/));
    await until(() => /30 of 30 personal pages saved/.test(text(root)), 8000);
    expect(new Set(seen).size).toBe(30); expect(seen).toHaveLength(30);   // nobody saved twice
    expect(max).toBeLessThanOrEqual(5);
    expect(set.mock.calls[0][2].headline).toContain('Biz01');
  });
  it('retries only the failed pages, and does not overwrite one that is already approved and saved', async () => {
    contacts = [0, 1, 2].map((i) => contact(`c${i}`, `Biz${i} Co`));
    let fail = true;
    const set = vi.fn(async (_p, id, variant) => { if (id === 'c1' && fail) { fail = false; throw new Error('Server busy'); } const c = contacts.find((x) => x.id === id); c.fields = { ...c.fields, variant }; });
    const { root } = mount([0, 1, 2].map((i) => profile(`Biz${i} Co`, i)), { setContactVariant: set });
    await root.ready;
    click(button(root, /Approve all ready \(3\)/)); click(button(root, /Save 3 approved pages/));
    await until(() => /2 of 3 personal pages saved · 1 failed/.test(text(root)));
    expect(text(root)).toMatch(/Server busy/);
    expect(button(root, /Approve all ready \(1\)/)).toBeTruthy();       // the two saved pages are not offered again
    click(button(root, /Retry failed pages \(1\)/));
    await until(() => /3 of 3 personal pages saved/.test(text(root)));
    expect(set).toHaveBeenCalledTimes(4);
  });
  it('carries colour, subheading, offer and (only when switched on) booking and checkout links in the saved page', async () => {
    contacts = [contact('c0', 'Biz0 Co')];
    const set = vi.fn(async () => {});
    const { root } = mount([profile('Biz0 Co', 0)], { setContactVariant: set });
    await root.ready;
    click(button(root, /Approve all ready/)); click(button(root, /Save 1 approved page/));
    await until(() => set.mock.calls.length === 1);
    expect(set.mock.calls[0][2]).toMatchObject({ accent: '#0b7285', subhead: 'Biz0 Co slogan', offer: { name: 'Biz0 Co 10% off' } });
    expect(set.mock.calls[0][2].bookingUrl).toBeUndefined(); expect(set.mock.calls[0][2].purchaseUrl).toBeUndefined();
    const on = document.createElement('div'); void on;
    const box = [...root.querySelectorAll('label')].find((l) => /own booking and checkout link/.test(l.textContent)).querySelector('input');
    box.checked = true; box.dispatchEvent(new Event('change', { bubbles: true }));
    expect(text(root)).toMatch(/Booking link: https:\/\/calendly\.com\/b0\/30/); expect(text(root)).toMatch(/Checkout link: https:\/\/buy\.stripe\.com\/b0/);
  });
});

describe('export', () => {
  it('leaves email out of the approved-links file unless the owner ticks the box', async () => {
    contacts = [contact('c1', 'Acme', { email: 'ann@acme.co' })];
    const files = []; const { root } = mount([customer('k1', 'Acme', 'https://img.test/acme.png')], { download: (name, t) => files.push(t) });
    await root.ready;
    click(button(root, /Export 1 approved link/));
    expect(files[0]).toContain('Acme'); expect(files[0]).toContain('https://x.test'); expect(files[0]).not.toContain('ann@acme.co');
    const box = [...root.querySelectorAll('label')].find((l) => /Include email/.test(l.textContent)).querySelector('input');
    box.checked = true; box.dispatchEvent(new Event('change', { bubbles: true }));
    click(button(root, /Export 1 approved link/));
    expect(files[1]).toContain('ann@acme.co');
  });
});

describe('per-contact video assignment', () => {
  const lib = [{ id: 'lib-0', url: 'https://c.test/a.mp4', businessKey: '', label: 'Intro' }, { id: 'lib-1', url: 'http://c.test/insecure.mp4', businessKey: '', label: 'Plain http' }];
  const sel = (root, name) => root.querySelector(`select[aria-label="Video for ${name}"]`);
  const pick = (root, name, v) => { const s = sel(root, name); s.value = v; s.dispatchEvent(new Event('change', { bubbles: true })); };
  it('shows the video section without a library list when the library has no videos', async () => {
    contacts = [contact('c1', 'Acme')];
    const { root } = mount([customer('k1', 'Acme', 'https://img.test/acme.png')]);
    await root.ready;
    expect(text(root)).toContain('3. Videos'); expect(sel(root, 'Acme')).toBeNull(); expect(root.querySelector('input[aria-label="Video address for Acme"]')).not.toBeNull(); expect(text(root)).toContain('5. Export approved links');
  });
  it('requires a chosen video once one is picked, puts it only on that contact, and saves it in the variant', async () => {
    contacts = [contact('c1', 'Acme'), contact('c2', 'Zed')];
    const { root, setContactVariant } = mount([customer('k1', 'Acme', 'https://img.test/acme.png'), customer('k2', 'Zed', 'https://img.test/zed.png')], { loadVideos: async () => lib });
    await root.ready;
    expect(text(root)).toContain('3. Videos'); expect(text(root)).toContain('5. Export approved links');
    expect(text(root)).toMatch(/2 of 2 personal pages are complete/);   // no video chosen yet: not required
    pick(root, 'Acme', 'lib-0');
    expect(text(root)).toMatch(/1 of 2 personal pages are complete/);    // Zed now lacks the required video
    click(button(root, /Approve all ready \(1\)/));
    click(button(root, /^Save 1 approved page$/));
    await until(() => setContactVariant.mock.calls.length === 1);
    expect(setContactVariant.mock.calls[0][1]).toBe('c1'); expect(setContactVariant.mock.calls[0][2].video).toBe('https://c.test/a.mp4');
  });
  it('lists a video that is not https as not assigned and does not attach it', async () => {
    contacts = [contact('c1', 'Acme')];
    const { root } = mount([customer('k1', 'Acme', 'https://img.test/acme.png')], { loadVideos: async () => lib });
    await root.ready;
    pick(root, 'Acme', 'lib-1');
    const list = root.querySelector('ul[aria-label="Videos not assigned"]');
    expect(list.textContent).toContain('the video link is not secure (https)');
    expect(text(root)).toMatch(/0 of 1 personal pages are complete/);
  });
});

describe('refresh (found by the browser run: contacts imported from a CSV never appeared in the panel)', () => {
  it('redraws from the contacts the tab now holds', async () => {
    const { root } = mount([customer('k1', 'Acme', 'https://img.test/acme.png')]);
    await root.ready;
    expect(text(root)).toContain('No contacts yet');
    contacts.push(contact('c1', 'Acme'));          // the Contacts tab imported a CSV and reloaded its list
    root.refresh();
    expect(text(root)).toMatch(/1 of 1 personal pages are complete/);
  });
});
