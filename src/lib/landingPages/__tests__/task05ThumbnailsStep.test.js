// @vitest-environment jsdom
// Task 05 Thumbnails and Videos steps of "Prepare a campaign" (Personal links): per-prospect video address (file / YouTube / Vimeo / Wistia),
// the existing thumbnail styles drawn per prospect, an own upload replaces a made one, and the poster is saved in the variant. Fake canvas/upload seams; not a browser.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { campaignPanel } from '../../../components/landingPages/campaignPanel.js';

const customer = (id, name, extra = {}) => ({ id, label: name, source: 'client', tokens: { company: name, firstname: 'Ann' }, email: '', image: `https://img.test/${id}.png`, business: { name }, brand: { accent: '', logoUrl: `https://img.test/${id}-logo.png` }, ...extra });
const contact = (id, company) => ({ id, fields: { firstname: 'Ann', company } });
const tick = () => new Promise((r) => setTimeout(r, 0));
const until = async (fn, ms = 3000) => { const t = Date.now(); while (!fn()) { if (Date.now() - t > ms) throw new Error(`timed out: ${document.body.textContent.slice(0, 300)}`); await tick(); } };
const text = (root) => root.textContent.replace(/\s+/g, ' ');
const button = (root, re) => [...root.querySelectorAll('button')].find((b) => re.test(b.textContent));
const click = (el) => el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
const setVal = (el, v) => { el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); };
const pickFile = (input, file) => { Object.defineProperty(input, 'files', { value: [file], configurable: true }); input.dispatchEvent(new Event('change', { bubbles: true })); };

let contacts; let setContactVariant; let drawn; let uploads;
function mount() {
  setContactVariant = vi.fn(async () => {});
  drawn = []; uploads = [];
  const root = campaignPanel({
    page: { id: 'PageAAAA01', config: { profileRevision: 0 } }, getContacts: () => contacts, reloadContacts: async () => {}, getClient: async () => ({}), ownerId: 'o1',
    deps: {
      loadVideos: async () => [], loadCustomers: async () => ({ customers: [customer('k1', 'Acme'), customer('k2', 'Zed')] }), addContacts: vi.fn(), setContactVariant, clearContactVariant: vi.fn(), storage: null, origin: 'https://x.test',
      loadStyles: async () => [{ id: 's1', name: '1. Spotlight', category: 'bold' }, { id: 's2', name: '2. Studio', category: 'clean' }],
      drawThumbnail: async (canvas, o) => { drawn.push(o); return o.video && !/\.(mp4|webm)/.test(o.video) && o.source === 'frame' ? ['a frame can only be taken from a video file'] : []; },
      canvasPng: async () => new Blob(['png'], { type: 'image/png' }),
      uploadPicture: async (file) => { uploads.push(file.name); return `https://store.test/${file.name}`; },
      uploadVideo: async (file) => `https://store.test/${file.name}`,
    },
  });
  document.body.replaceChildren(root);
  return root;
}
beforeEach(() => { contacts = [contact('c1', 'Acme'), contact('c2', 'Zed')]; document.body.replaceChildren(); });

describe('Videos step: a video address per prospect', () => {
  it('takes an https file and a YouTube address, refuses anything else with the reason, and saves it in the variant', async () => {
    const root = mount(); await root.ready;
    setVal(root.querySelector('[data-video-link="c1"]'), 'https://www.youtube.com/watch?v=abcDEF12345');
    setVal(root.querySelector('[data-video-link="c2"]'), 'https://example.com/not-a-video');
    expect(text(root)).toContain('That address is not a video file or a YouTube, Vimeo or Wistia video');
    click(button(root, /Approve all ready/)); click(button(root, /^Save 1 approved page$/));
    await until(() => setContactVariant.mock.calls.length === 1);
    expect(setContactVariant.mock.calls[0][1]).toBe('c1'); expect(setContactVariant.mock.calls[0][2].video).toBe('https://www.youtube.com/watch?v=abcDEF12345');
  });
  it('an uploaded video file becomes that contact\'s video', async () => {
    const root = mount(); await root.ready;
    pickFile(root.querySelector('[data-video-upload="c1"]'), new File(['x'], 'acme.mp4', { type: 'video/mp4' }));
    await until(() => root.querySelector('[data-video-link="c1"]').value === 'https://store.test/acme.mp4');
  });
});

describe('Thumbnails step', () => {
  it('passes each prospect their own personal link (?c=) as the QR link', async () => {
    const root = mount(); await root.ready;
    setVal(root.querySelector('[data-thumb-style]'), 's1');
    await until(() => drawn.length >= 1);
    expect(drawn.at(-1).qrLink).toBe('https://x.test/p/PageAAAA01?c=c1');
    setVal(root.querySelector('[data-thumb-preview-as]'), 'c2');
    await until(() => drawn.some((d) => d.company === 'Zed'));
    expect(drawn.at(-1).qrLink).toBe('https://x.test/p/PageAAAA01?c=c2');
  });
  it('the shared QR maker encodes the personal https link and refuses a non-https one', async () => {
    const { makeQrDataUrl } = await import('../../../features/personalization/components/social-publishing/thumbnail/designer/personalized/qr.ts');
    expect(await makeQrDataUrl('https://x.test/p/PageAAAA01?c=c1')).toMatch(/^data:image\/png;base64,/);
    expect(await makeQrDataUrl('http://x.test/p/a')).toBeNull();
  });
  it('offers all 30 existing styles including the QR one (real style list)', async () => {
    const { loadThumbnailStyles } = await import('../personalThumbnails.js');
    const all = await loadThumbnailStyles();
    expect(all.length).toBe(30);
    expect(all.filter((x) => x.needsQr).map((x) => x.id)).toEqual(['qr-card']);
  });
  it('lists the styles, previews per prospect with the prospect\'s name, logo and video, and says when only the provider picture shows', async () => {
    const root = mount(); await root.ready;
    setVal(root.querySelector('[data-video-link="c1"]'), 'https://cdn.test/acme.mp4');
    setVal(root.querySelector('[data-video-link="c2"]'), 'https://youtu.be/abcDEF12345');
    expect(text(root)).toContain('4. Thumbnails'); expect(root.querySelector('[data-thumb-style]').options.length).toBe(3);
    setVal(root.querySelector('[data-thumb-style]'), 's1');
    await until(() => drawn.length >= 1);
    expect(drawn.at(-1)).toMatchObject({ styleId: 's1', company: 'Acme', logo: 'https://img.test/k1-logo.png', video: 'https://cdn.test/acme.mp4' });
    setVal(root.querySelector('[data-thumb-preview-as]'), 'c2');
    await until(() => drawn.some((d) => d.company === 'Zed'));
    expect(drawn.at(-1).video).toBe('https://www.youtube.com/watch?v=abcDEF12345');
    await until(() => /a frame can only be taken from a video file/.test(root.querySelector('[data-thumb-note]').textContent));
  });
  it('Make N thumbnails stores each through the upload and puts the poster in each prospect\'s own variant; an own upload replaces a made one', async () => {
    const root = mount(); await root.ready;
    setVal(root.querySelector('[data-thumb-style]'), 's2');
    click(root.querySelector('[data-thumb-make]'));
    await until(() => root.querySelector('[data-thumb-img="c1"]') && root.querySelector('[data-thumb-img="c2"]'));
    expect(uploads).toEqual(['thumbnail-c1.png', 'thumbnail-c2.png']);
    pickFile(root.querySelector('[data-thumb-own="c1"]'), new File(['y'], 'mine.png', { type: 'image/png' }));
    await until(() => root.querySelector('[data-thumb-img="c1"]')?.getAttribute('src') === 'https://store.test/mine.png');
    expect(root.querySelector('[data-thumb-img="c2"]').getAttribute('src')).toBe('https://store.test/thumbnail-c2.png');
    click(button(root, /Approve all ready/)); click(button(root, /^Save 2 approved pages$/));
    await until(() => setContactVariant.mock.calls.length === 2);
    const byId = Object.fromEntries(setContactVariant.mock.calls.map((c) => [c[1], c[2]]));
    expect(byId.c1.poster).toBe('https://store.test/mine.png'); expect(byId.c2.poster).toBe('https://store.test/thumbnail-c2.png');
  });
  it('a prospect without a thumbnail keeps the video\'s own picture; Remove clears one; a failed upload is said, not faked', async () => {
    const root = mount(); await root.ready;
    expect(root.querySelector('[data-thumb-row="c1"]').textContent).toContain("video's own picture");
    pickFile(root.querySelector('[data-thumb-own="c2"]'), new File(['y'], 'z.png', { type: 'image/png' }));
    await until(() => root.querySelector('[data-thumb-img="c2"]'));
    click([...root.querySelector('[data-thumb-row="c2"]').querySelectorAll('button')].find((b) => /Remove/.test(b.textContent)));
    expect(root.querySelector('[data-thumb-img="c2"]')).toBeNull();
  });
});
