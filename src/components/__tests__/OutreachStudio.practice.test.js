// @vitest-environment jsdom
// The real Video Outreach studio: the "Practice Sales Call" button saves only what is on screen and opens SmartSales AI.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../../lib/routeUrl.js', () => ({ goTo: vi.fn() }));
const { goTo } = await import('../../lib/routeUrl.js');
const { peekBriefing, clearBriefing } = await import('../../lib/smartsales/briefing.ts');
const { OutreachStudio } = await import('../OutreachStudio.js');

const flush = () => new Promise((r) => setTimeout(r, 20));
const SCRIPT = 'Hi, I made this video for your team about faster bookings.';
const contact = (n, company) => ({ id: `c${n}`, name: `Person ${n}`, email: `p${n}@example.test`, company, website: company ? 'https://acme.example' : '' });

async function open(contacts) {
  localStorage.setItem('outreach-draft-v1', JSON.stringify({ name: 'Spring outreach', script: SCRIPT, contacts }));
  document.body.appendChild(OutreachStudio());
  await flush();
  // Step 1 (Record) is the full-window editor that carries the Script tool; the browser's Back/Forward handler opens it.
  window.dispatchEvent(new window.PopStateEvent('popstate', { state: { outreachStep: 1 } }));
  await flush();
  document.querySelector('[data-editor-tool="script"]').click();
  await flush();
  return document.querySelector('button[data-practice-call]');
}

let fetchSpy; let sendBeaconSpy; let openSpy;
beforeEach(() => {
  document.body.innerHTML = ''; localStorage.clear(); clearBriefing(); goTo.mockReset();
  fetchSpy = vi.fn(async () => ({ ok: true, json: async () => ({}), text: async () => '' }));
  vi.stubGlobal('fetch', fetchSpy);
  sendBeaconSpy = vi.fn(); navigator.sendBeacon = sendBeaconSpy;
  openSpy = vi.spyOn(window, 'open').mockImplementation(() => null);
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('Video Outreach: Practice Sales Call', () => {
  it('with exactly one named prospect it saves that business and the script as an assumed fact, then opens SmartSales', async () => {
    const btn = await open([contact(1, 'Acme Dental')]);
    expect(btn).not.toBeNull();
    fetchSpy.mockClear();
    btn.click();
    const b = peekBriefing();
    expect(b?.businessName).toBe('Acme Dental');
    expect(b?.source).toBe('video');
    const script = b.facts.find((f) => f.text.includes(SCRIPT));
    expect(script?.provenance).toBe('assumed');
    expect(b.facts.every((f) => f.provenance === 'assumed')).toBe(true);
    expect(goTo).toHaveBeenCalledWith('smartsales', expect.objectContaining({ intent: 'practice', source: 'video' }));
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(sendBeaconSpy).not.toHaveBeenCalled();
    expect(openSpy).not.toHaveBeenCalled();
  });

  it.each([[[]], [[contact(1, 'Acme Dental'), contact(2, 'Beta Plumbing')]]])('with %j prospects it saves no briefing, still navigates and contacts nobody', async (list) => {
    const btn = await open(list);
    fetchSpy.mockClear();
    btn.click();
    expect(peekBriefing()).toBeNull();
    expect(goTo).toHaveBeenCalledTimes(1);
    expect(goTo.mock.calls[0][0]).toBe('smartsales');
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(sendBeaconSpy).not.toHaveBeenCalled();
    expect(openSpy).not.toHaveBeenCalled();
  });
});
