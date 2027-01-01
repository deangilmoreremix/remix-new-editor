import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import * as router from '../lib/router.js';
import {
  getVideoMetadata,
  downloadFrame,
  copyToClipboard,
  saveDraft,
  saveTemplate,
  duplicateTemplate,
  listTemplates,
  listDrafts,
  deleteTemplate,
  deleteDraft,
  sendToStoryboard,
} from '../lib/editor/renderActions.js';

describe('renderActions', () => {
  let localStorageMock;
  let originalLocalStorage;
  let navigateSpy;

  beforeEach(() => {
    originalLocalStorage = global.localStorage;
    const store = {};

    localStorageMock = {
      getItem: vi.fn((key) => store[key] ?? null),
      setItem: vi.fn((key, value) => { store[key] = value; }),
      removeItem: vi.fn((key) => { delete store[key]; }),
      clear: vi.fn(() => { for (const k in store) delete store[k]; }),
    };

    global.localStorage = localStorageMock;
    navigateSpy = vi.spyOn(router, 'navigate').mockImplementation(() => {});
  });

  afterEach(() => {
    localStorageMock.clear();
    global.localStorage = originalLocalStorage;
    vi.restoreAllMocks();
  });

  describe('saveDraft', () => {
    it('persists entry with id and timestamps', () => {
      const entry = saveDraft({ label: 'my draft' });
      expect(entry).toHaveProperty('id');
      expect(entry).toHaveProperty('createdAt');
      expect(entry).toHaveProperty('updatedAt');
      expect(typeof entry.id).toBe('string');
      expect(typeof entry.createdAt).toBe('number');
      expect(typeof entry.updatedAt).toBe('number');
    });
  });

  describe('saveTemplate', () => {
    it('persists entry with id and timestamps', () => {
      const entry = saveTemplate({ label: 'my template' });
      expect(entry).toHaveProperty('id');
      expect(entry).toHaveProperty('createdAt');
      expect(entry).toHaveProperty('updatedAt');
      expect(typeof entry.id).toBe('string');
    });
  });

  describe('drafts/templates isolation', () => {
    it('saves drafts and templates separately', () => {
      saveDraft({ label: 'draft 1' });
      saveTemplate({ label: 'template 1' });

      const drafts = listDrafts();
      const templates = listTemplates();

      expect(drafts).toHaveLength(1);
      expect(drafts[0].label).toBe('draft 1');
      expect(templates).toHaveLength(1);
      expect(templates[0].label).toBe('template 1');
    });
  });

  describe('duplicateTemplate', () => {
    it('returns copy with "(Copy)" suffix', () => {
      const original = saveTemplate({ label: 'original' });
      const copy = duplicateTemplate(original.id);

      expect(copy.label).toBe('original (Copy)');
      expect(copy.id).not.toBe(original.id);
    });
  });

  describe('deleteDraft', () => {
    it('removes draft by id', () => {
      const entry = saveDraft({ label: 'to delete' });
      deleteDraft(entry.id);
      expect(listDrafts()).toHaveLength(0);
    });
  });

  describe('deleteTemplate', () => {
    it('removes template by id', () => {
      const entry = saveTemplate({ label: 'to delete' });
      deleteTemplate(entry.id);
      expect(listTemplates()).toHaveLength(0);
    });
  });

  describe('copyToClipboard', () => {
    it('uses clipboard API with execCommand fallback', async () => {
      const writeText = vi.fn();
      const mockDocument = {
        body: { appendChild: vi.fn(), removeChild: vi.fn() },
        createElement: vi.fn(() => ({
          value: '',
          select: vi.fn(),
        })),
        execCommand: vi.fn(),
      };
      const originalDocument = global.document;
      global.document = mockDocument;
      global.navigator = { clipboard: { writeText } };

      await copyToClipboard('hello world');

      expect(writeText).toHaveBeenCalledWith('hello world');
      global.document = originalDocument;
    });

    it('falls back to execCommand when clipboard API fails', async () => {
      const mockDocument = {
        body: { appendChild: vi.fn(), removeChild: vi.fn() },
        createElement: vi.fn(() => ({
          value: '',
          select: vi.fn(),
          style: {},
        })),
        execCommand: vi.fn(),
      };
      const originalDocument = global.document;
      global.document = mockDocument;
      global.navigator = {
        clipboard: {
          writeText: vi.fn(() => { throw new Error('fail'); }),
        },
      };

      await copyToClipboard('fallback text');

      expect(mockDocument.execCommand).toHaveBeenCalledWith('copy');
      global.document = originalDocument;
    });
  });

  describe('sendToStoryboard', () => {
    it('calls navigate with storyboard page and params', () => {
      sendToStoryboard('video-123', 'https://example.com/video.mp4');
      expect(navigateSpy).toHaveBeenCalledWith('storyboard', {
        videoId: 'video-123',
        videoUrl: 'https://example.com/video.mp4',
      });
    });
  });

  describe('getVideoMetadata', () => {
    it('returns null for empty url', async () => {
      const result = await getVideoMetadata('');
      expect(result).toBeNull();
    });

    it('returns the real duration and size, not the values after the element is reset', async () => {
      // Like a browser: emptying the source and reloading resets the duration to NaN and the size to 0.
      class FakeVideo extends globalThis.EventTarget {
        constructor() { super(); this.duration = NaN; this.videoWidth = 0; this.videoHeight = 0; this.src = ''; this.preload = ''; }
        load() { if (!this.src) { this.duration = NaN; this.videoWidth = 0; this.videoHeight = 0; } }
      }
      const fake = new FakeVideo();
      const realCreate = document.createElement.bind(document);
      const spy = vi.spyOn(document, 'createElement').mockImplementation((tag, ...rest) => (tag === 'video' ? fake : realCreate(tag, ...rest)));
      try {
        const pending = getVideoMetadata('https://example.com/clip.mp4');
        fake.duration = 6.2; fake.videoWidth = 1280; fake.videoHeight = 720; // the file's metadata arrives
        fake.dispatchEvent(new Event('loadedmetadata'));
        await expect(pending).resolves.toEqual({ duration: 6.2, width: 1280, height: 720 });
      } finally {
        spy.mockRestore();
      }
    });
  });
});
