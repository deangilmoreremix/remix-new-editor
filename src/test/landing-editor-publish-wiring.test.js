// @vitest-environment jsdom
// The Video Pages studio editor: its own Publish button (inside the visual editor) publishes the page, keeps a live page live,
// and asks before publishing sample content. Driven through the real studio with the data layer and the editor stubbed.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { TEMPLATES } from '../lib/landingPages/templates.js';

const h = vi.hoisted(() => ({ pages: [], editorOpts: null, updatePage: null, row: null }));
vi.mock('../lib/supabase.js', () => ({
  supabase: {}, primeSupabaseIdentity: vi.fn(async () => {}), getClerkUserId: () => 'user_1', isSupabaseConfigured: () => true,
}));
vi.mock('../lib/landingPages/client.js', () => ({
  listPages: vi.fn(async () => h.pages),
  updatePage: (...a) => h.updatePage(...a),
  deletePage: vi.fn(), pageUrl: (id) => `https://example.test/p/${id}`, embedCode: (id) => `<iframe src="${id}">`,
  fetchPageStats: vi.fn(async () => ({})), listContacts: vi.fn(async () => []),
}));
vi.mock('../lib/landingPages/editor/mount.jsx', () => ({ mountPageEditor: (_host, opts) => { h.editorOpts = opts; return { destroy: vi.fn() }; } }));
vi.mock('../components/studio/landingPageAction.js', () => ({ recentItems: vi.fn(async () => []) }));
vi.mock('../lib/loading.js', () => ({ showToast: vi.fn() }));

import { LandingPagesStudio } from '../components/LandingPagesStudio.js';
import { showToast } from '../lib/loading.js';

const tpl = TEMPLATES.find((t) => t.editable);
const tick = () => new Promise((r) => setTimeout(r, 0));
const flush = async () => { for (let i = 0; i < 8; i += 1) await tick(); };
const btn = (text) => [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === text);

// Opens a saved page in the studio editor and returns the editor's own Publish callback.
const openEditor = async (page) => {
  h.pages = [page];
  h.row = page;
  const studio = LandingPagesStudio({ embedded: true });
  document.body.appendChild(studio);
  await flush();
  btn('Edit').click();
  await flush();
  return studio;
};
const makePage = (over = {}) => ({ id: 'pg1', title: 'My page', published: false, config: { template: tpl.id, editor: tpl.editorData }, ...over });

describe("Video Pages studio: the editor's own Publish button", () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    h.editorOpts = null;
    // Behaves like the table: a save without a `published` value leaves it as it was.
    h.updatePage = vi.fn(async (_c, _id, patch) => { h.row = { ...h.row, ...patch, ...(patch.published === undefined ? { published: h.row.published } : {}) }; return h.row; });
    vi.mocked(showToast).mockClear();
  });
  afterEach(() => vi.restoreAllMocks());

  it('publishes a draft page and tells you the link is ready', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    await openEditor(makePage());
    h.editorOpts.onPublish();
    await flush();
    expect(h.updatePage.mock.calls.some((c) => c[2]?.published === true)).toBe(true);
    expect(showToast).toHaveBeenCalledWith('Published. Your link is ready.', 'success', 3000);
    expect(document.body.textContent).toContain('https://example.test/p/pg1');
  });

  it('keeps an already-live page live (saves the edits, never unpublishes it)', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    await openEditor(makePage({ published: true }));
    h.editorOpts.onPublish();
    await flush();
    expect(h.updatePage).toHaveBeenCalled();
    expect(h.updatePage.mock.calls.some((c) => c[2]?.published === false)).toBe(false);
    expect(btn('Unpublish')).toBeTruthy(); // still live
  });

  it('declining the sample-content warning leaves the page a draft and says so', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(false);
    await openEditor(makePage());
    h.editorOpts.onPublish();
    await flush();
    expect(window.confirm).toHaveBeenCalled();
    expect(h.updatePage).not.toHaveBeenCalled();
    expect(showToast).toHaveBeenCalledWith('Not published. Replace the sample content, then publish.', 'info', 3500);
    expect(btn('Publish')).toBeTruthy(); // still a draft
  });
});
