// Test setup for Vitest
// Mock browser APIs and global objects

 
// Polyfill minimal browser globals so lib files that touch `window`/`document`
// at module load time don't crash in node env (e.g. analytics.js registers
// a `pageview` listener on import).
if (typeof globalThis.window === 'undefined') {
  globalThis.window = {
    addEventListener: () => {},
    removeEventListener: () => {},
    location: { href: 'http://localhost/' },
  };
}
if (typeof globalThis.document === 'undefined') {
  globalThis.document = {
    addEventListener: () => {},
    removeEventListener: () => {},
  };
}
if (typeof globalThis.navigator === 'undefined') {
  globalThis.navigator = { userAgent: 'node' };
}
if (typeof globalThis.HTMLElement === 'undefined') {
  // Minimal stub so `value instanceof HTMLElement` works in node env.
  globalThis.HTMLElement = class HTMLElement {};
}
if (typeof globalThis.document === 'undefined' || typeof globalThis.document.createElement !== 'function') {
  // Minimal DOM shim that mimics the textContent→innerHTML round-trip used
  // by `escapeHtml` in src/lib/security.js. Real browsers/jsdom handle this
  // automatically; in pure node we need to escape manually.
  const escapeForInnerHTML = (s) => String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
  class FakeElement extends globalThis.HTMLElement {
    constructor(tag) {
      super();
      this.tagName = tag.toUpperCase();
      this._textContent = '';
    }
    get textContent() { return this._textContent; }
    set textContent(v) { this._textContent = String(v); }
    get innerHTML() { return escapeForInnerHTML(this._textContent); }
    set innerHTML(v) { this._textContent = String(v); }
  }
  globalThis.document = {
    addEventListener: () => {},
    removeEventListener: () => {},
    createElement: (tag) => new FakeElement(tag),
  };
}

const localStorageStore = new Map();
const localStorageMock = {
  getItem: vi.fn((key) => (localStorageStore.has(key) ? localStorageStore.get(key) : null)),
  setItem: vi.fn((key, value) => localStorageStore.set(key, value)),
  removeItem: vi.fn((key) => localStorageStore.delete(key)),
  clear: vi.fn(() => localStorageStore.clear()),
  // Clerk's browser library calls key()/length on a timer; without them the
  // run ends with an unhandled rejection and a non-zero exit (flaky CI gate).
  key: vi.fn((index) => Array.from(localStorageStore.keys())[index] ?? null),
  get length() { return localStorageStore.size; },
};
global.localStorage = localStorageMock;

const sessionStorageMock = {
  getItem: vi.fn(),
  setItem: vi.fn(),
  removeItem: vi.fn(),
  clear: vi.fn(),
};
global.sessionStorage = sessionStorageMock;

// Stub indexedDB so modules that call it during eval do not crash
if (typeof globalThis.indexedDB === 'undefined') {
  globalThis.indexedDB = {
    open: () => ({
      result: null,
      onerror: null,
      onsuccess: null,
      onupgradeneeded: null,
      setTransaction() {},
    }),
  };
}

// Mock fetch
global.fetch = vi.fn();

// Polyfill scrollIntoView for jsdom (not implemented by default)
if (typeof globalThis.HTMLElement !== 'undefined' && !globalThis.HTMLElement.prototype.scrollIntoView) {
  globalThis.HTMLElement.prototype.scrollIntoView = function() {};
}

// Mock console methods to reduce noise in tests
const originalConsole = global.console;
global.console = {
  ...originalConsole,
  log: vi.fn(),
  warn: vi.fn(),
  error: vi.fn(),
  info: vi.fn(),
  debug: vi.fn(),
};

// Provide default test values for required env vars so modules don't throw
// during import/initialization in the test environment.
if (typeof globalThis.process === 'undefined') {
  globalThis.process = { env: {} };
}
if (!globalThis.process.env) {
  globalThis.process.env = {};
}
globalThis.process.env.VITE_SUPABASE_URL = globalThis.process.env.VITE_SUPABASE_URL || 'http://localhost:54321';
globalThis.process.env.VITE_SUPABASE_ANON_KEY = globalThis.process.env.VITE_SUPABASE_ANON_KEY || 'test-anon-key';
globalThis.process.env.FAL_KEY = globalThis.process.env.FAL_KEY || 'test-fal-key';

// Mock interactjs (used by Personalizer.js for drag/resize)
if (typeof globalThis.interact === 'undefined') {
  globalThis.interact = () => ({
    draggable: () => ({
      modifiers: [],
      on: () => {},
    }),
    resizable: () => ({
      restrictEdges: {},
      modifiers: [],
      on: () => {},
    }),
    modifiers: {
      restrictRect: () => ({}),
    },
  });
}

// Mock JSX/demo imports that break in the test environment
try {
  vi.mock('../../src/components/demos/DemoRail.jsx', () => ({
    createDemoRail: () => document.createElement('div'),
  }));
} catch {
  // vi not available or mock already registered
}

// Polyfill scrollIntoView for jsdom (not implemented in jsdom)
if (typeof HTMLElement !== 'undefined' && !HTMLElement.prototype.scrollIntoView) {
  HTMLElement.prototype.scrollIntoView = () => {};
}

// Fix TextEncoder/Uint8Array invariant for esbuild compatibility.
// Under the jsdom environment Vitest copies jsdom's realm globals onto the global
// object, so `globalThis.Uint8Array` belongs to jsdom's realm. The native
// TextEncoder, however, produces a Node-realm Uint8Array, so the
// `new TextEncoder().encode("") instanceof Uint8Array` check esbuild runs at
// import time is cross-realm-false and esbuild throws an invariant violation.
// Wrap the encoder so `encode()` always returns an array built with the current
// (global) Uint8Array constructor, restoring the instanceof check to true.
if (typeof globalThis.TextEncoder !== 'undefined') {
  const NativeTextEncoder = globalThis.TextEncoder;
  class SafeTextEncoder {
    encode(input) {
      const result = new NativeTextEncoder().encode(input);
      return result instanceof Uint8Array ? result : Uint8Array.from(result);
    }
    encodeInto(src, dest) {
      return new NativeTextEncoder().encodeInto(src, dest);
    }
    get encoding() { return 'utf-8'; }
  }
  globalThis.TextEncoder = SafeTextEncoder;
}
