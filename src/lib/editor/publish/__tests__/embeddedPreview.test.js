// @vitest-environment jsdom
// VO-10 slice C review fix: the embedded /watch player of an owner preview (`?embed=1&preview=1`, passed on only after the page server said the viewer owns the page)
// submits nothing; the same player opened without preview submits as usual.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { mountWatchPage } from '../../../../pages/WatchPage.jsx';

const T = 20;
const clip = (s, e, x) => ({ left: (s / T) * 100, width: ((e - s) / T) * 100, ...x });
const project = () => ({
  version: 1, title: 'Demo', timelineSeconds: T, listBuilder: null,
  tracks: [
    { id: 'v', type: 'video', items: [clip(0, 20, { id: 'vid', type: 'video', src: 'https://cdn/x.mp4' })] },
    { id: 't', type: 'text', items: [clip(5, 6, { id: 'lf', type: 'lead-form', heading: 'Hi', fields: [{ id: 'email', type: 'email', label: 'Email', required: true }], ctaText: 'Send', skipButtonEnabled: true })] },
  ],
});
function engine() {
  const e = { onFrame: null, playing: false };
  const create = (host, o) => { e.onFrame = o.onFrame; return { play: () => { e.playing = true; }, pause: () => { e.playing = false; }, seekToFrame() {}, update() {}, destroy() {} }; };
  return { e, create };
}
async function submitFormIn(search) {
  document.body.innerHTML = ''; const box = document.createElement('div'); document.body.appendChild(box);
  globalThis.history.replaceState(null, '', `/watch/abcdefgh12${search}`);
  const { e, create } = engine(); const onLead = vi.fn(async () => ({ stored: true }));
  const player = await mountWatchPage(box, 'abcdefgh12', { fetchVideo: async () => ({ id: 'abcdefgh12', title: 'Demo', project: project() }), createEngine: create, analytics: { track: vi.fn(), onPlayerChange: vi.fn(), destroy: vi.fn(), sessionId: null }, onLead });
  player.play(); e.onFrame(Math.round(5.2 * 30));
  const form = box.querySelector('form');
  form.querySelector('input').value = 'ann@example.com'; form.dispatchEvent(new Event('submit', { cancelable: true }));
  await new Promise((r) => setTimeout(r, 0));
  return onLead;
}
describe('embedded player in an owner preview', () => {
  beforeEach(() => { try { sessionStorage.clear(); } catch { /* none */ } });
  it('a lead form submits nothing with embed=1&preview=1', async () => { expect((await submitFormIn('?embed=1&preview=1&consent=off')).mock.calls.length).toBe(0); });
  it('the same player without preview submits as usual (and preview without embed does nothing)', async () => {
    expect((await submitFormIn('?embed=1')).mock.calls.length).toBe(1);
    expect((await submitFormIn('?preview=1')).mock.calls.length).toBe(1);
  });
});
