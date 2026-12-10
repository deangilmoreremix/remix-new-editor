import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

// apps/smartwarmupai-brand/live-config.js runs as a plain script before the dashboard; run it against a fake window.
const source = readFileSync(`${process.cwd()}/apps/smartwarmupai-brand/live-config.js`, 'utf8');

const memory = (data) => ({
  getItem: (k) => (k in data ? data[k] : null),
  setItem: (k, v) => { data[k] = String(v); },
  removeItem: (k) => { delete data[k]; },
});

const SIGNED_IN = '__client_uat=1733000000';

function load(search, saved = {}, cookie = SIGNED_IN) {
  const local = { ...saved };
  const session = {};
  const win = { location: { search }, document: { cookie } };
  const realLocal = memory(local);
  const realSession = memory(session);
  Object.defineProperty(win, 'localStorage', { configurable: true, enumerable: true, get: () => realLocal });
  Object.defineProperty(win, 'sessionStorage', { configurable: true, enumerable: true, get: () => realSession });
  win.window = win;
  vm.runInNewContext(source, win);
  return { win, local, session };
}

describe('SmartWarmupAI live config', () => {
  it('keeps the demo out of the saved state a buyer’s live dashboard uses', () => {
    const { win, local, session } = load('?swai_demo=1', { 'warmbly-storage': 'live workspace' });
    expect(win.__WARMBLY_ENV__).toEqual({ DEMO: '1', HOST_SESSION: '0' });
    expect(session['smartwarmupai-demo']).toBe('1'); // the tab still remembers it is on the demo
    expect(win.localStorage.getItem('warmbly-storage')).toBeNull();
    win.localStorage.setItem('warmbly-storage', 'demo workspace');
    win.sessionStorage.setItem('client-view', 'demo');
    expect(win.localStorage.getItem('warmbly-storage')).toBe('demo workspace');
    expect(win.localStorage.length).toBe(1);
    expect(win.localStorage.key(0)).toBe('warmbly-storage');
    expect(local['warmbly-storage']).toBe('live workspace');
    expect(session['client-view']).toBeUndefined();
  });

  it('leaves the live dashboard on the real storage', () => {
    const { win, local } = load('?swai_demo=0');
    expect(win.__WARMBLY_ENV__.DEMO).toBe('0');
    win.localStorage.setItem('warmbly-storage', 'live workspace');
    expect(local['warmbly-storage']).toBe('live workspace');
  });

  it('gives a signed-in visitor the live backend when no flag is set', () => {
    const { win } = load('');
    expect(win.__WARMBLY_ENV__).toEqual({ DEMO: '0', HOST_SESSION: '1', API_URL: 'https://smartvid.app/smartwarmupai-api', APP_URL: 'https://smartvid.app' });
  });

  it('gives a visitor with no SmartVideo session the demo, with no sign-in, even with ?swai_demo=0', () => {
    for (const search of ['', '?swai_demo=0']) {
      for (const cookie of ['', 'a=1; __client_uat=0']) {
        const { win, local } = load(search, { 'warmbly-storage': 'live workspace' }, cookie);
        expect(win.__WARMBLY_ENV__).toEqual({ DEMO: '1', HOST_SESSION: '0' });
        expect(win.localStorage.getItem('warmbly-storage')).toBeNull();
        expect(local['warmbly-storage']).toBe('live workspace');
      }
    }
  });
});
