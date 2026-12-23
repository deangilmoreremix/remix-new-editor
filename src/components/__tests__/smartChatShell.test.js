// @vitest-environment jsdom
// SmartChat shell: on a deployed site with no SmartChat address it must say so (no spinner, no iframe address);
// once an address is configured it frames that address and offers Retry.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../../lib/studioChrome.js', () => ({ mountStudioChrome: (el, o) => { if (o?.currentRoute) el.dataset.studio = o.currentRoute; return {}; } }));
vi.mock('../../lib/routeUrl.js', () => ({ goTo: vi.fn() }));
vi.mock('../../lib/clerkEntitlements.js', () => ({ waitForClerkLoaded: () => Promise.resolve() }));

const signIn = (status, body) => {
  window.Clerk = { session: { getToken: async () => 'clerk-token' } };
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: status === 200, status, json: async () => body })));
};
const settle = () => new Promise((r) => setTimeout(r, 0));
const exchange = 'https://smartchat.example.test/_gate/exchange?token=abc';

async function mountShell(env, args) {
  vi.resetModules();
  vi.stubEnv('DEV', env.dev);
  vi.stubEnv('VITE_VIDEO_AGENT_STUDIO_URL', env.url);
  const { VideoAgentStudioShell } = await import('../VideoAgentStudioShell.js');
  const el = VideoAgentStudioShell(args);
  document.body.appendChild(el);
  return el;
}

describe('SmartChat shell', () => {
  beforeEach(() => { document.body.innerHTML = ''; signIn(200, { url: exchange }); });
  afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); delete window.Clerk; });

  it('shows "not available yet" and loads nothing when no address is configured on a deployed site', async () => {
    const el = await mountShell({ dev: false, url: '' });
    const frame = el.querySelector('#va-iframe');
    expect(frame.getAttribute('src')).toBeNull();
    expect(el.querySelector('#va-error').classList.contains('hidden')).toBe(false);
    expect(el.querySelector('#va-error').textContent).toContain('SmartChat is not available yet');
    expect(el.querySelector('#va-splash')).toBeNull();
    expect(el.querySelector('#va-retry')).toBeNull();
    expect(el.textContent).not.toMatch(/npm run/);
    expect(el.dataset.studio).toBe('smartchat');
    el.cleanup();
  });

  it('frames the editor through the one-time sign-in address, with SmartChat branding', async () => {
    const el = await mountShell({ dev: false, url: 'https://smartchat.example.test' });
    await settle();
    expect(el.querySelector('#va-iframe').getAttribute('src')).toBe(exchange);
    expect(el.querySelector('h1').textContent).toBe('SmartChat');
    expect(el.querySelector('#va-error').classList.contains('hidden')).toBe(true);
    expect(el.querySelector('#va-retry').className).toMatch(/btn-primary-modern/);
    expect(el.textContent).not.toMatch(/npm run/);
    el.cleanup();
  });

  it('opens a given project through the editor\'s own #/editor/<id> route', async () => {
    const el = await mountShell({ dev: false, url: 'https://smartchat.example.test/' }, { initialProjectId: 'p 1' });
    await settle();
    expect(el.querySelector('#va-iframe').getAttribute('src')).toBe(`${exchange}#/editor/p%201`);
    el.cleanup();
  });

  it('loads nothing and says why for an unlisted account or a foreign address', async () => {
    for (const [status, body, text] of [
      [403, { error: 'not_allowed' }, 'limited to approved accounts'],
      [200, { url: 'https://evil.test/_gate/exchange?token=x' }, 'SmartChat did not load'],
    ]) {
      document.body.innerHTML = '';
      signIn(status, body);
      const el = await mountShell({ dev: false, url: 'https://smartchat.example.test' });
      await settle();
      expect(el.querySelector('#va-iframe').getAttribute('src')).toBeNull();
      expect(el.querySelector('#va-error').textContent).toContain(text);
      el.cleanup();
    }
  });
});
