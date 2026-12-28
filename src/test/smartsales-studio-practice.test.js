// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../lib/routeUrl.js', () => ({ goTo: vi.fn() }));

import { goTo } from '../lib/routeUrl.js';
import { peekBriefing, clearBriefing } from '../lib/smartsales/briefing.ts';
import { practiceFromStudio } from '../lib/smartsalesStudioPractice.js';
import { openSmartSpeechModal } from '../lib/editor/agent/smartSpeechModal.js';

const memory = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }; };

beforeEach(() => { localStorage.clear(); clearBriefing(); goTo.mockReset(); });

describe('practiceFromStudio (Video Outreach / Video Pages / Smart Speech)', () => {
  it('saves name, website and labels the offer and script as assumed, then opens SmartSales', () => {
    const r = practiceFromStudio({ businessName: 'Acme Dental', website: 'https://acme.example', script: 'Hi, I recorded this for you', offer: 'Free whitening' });
    expect(r.saved).toBe(true);
    const b = peekBriefing();
    expect(b.businessName).toBe('Acme Dental');
    expect(b.website).toBe('https://acme.example');
    expect(b.facts.every((f) => f.provenance === 'assumed')).toBe(true);
    expect(b.facts.map((f) => f.text).join('|')).toMatch(/Draft script: Hi, I recorded/);
    expect(goTo).toHaveBeenCalledWith('smartsales', expect.objectContaining({ intent: 'practice', source: 'video', businessName: 'Acme Dental' }));
  });

  it('with no business on screen it invents nothing: no briefing, still navigates', () => {
    const r = practiceFromStudio({ script: 'Just a script' });
    expect(r.saved).toBe(false);
    expect(peekBriefing()).toBeNull();
    expect(goTo).toHaveBeenCalledTimes(1);
  });
});

describe('Smart Speech "Practise this script"', () => {
  it('hands over the script text and the active contact business, then navigates', () => {
    const m = openSmartSpeechModal({ storage: memory(), tokens: [], business: () => ({ name: 'Northwind', website: 'https://nw.example' }) });
    m.el.querySelector('[data-k="text"]').value = 'Hello there';
    m.el.querySelector('[data-k="text"]').dispatchEvent(new Event('input', { bubbles: true }));
    m.el.querySelector('[data-act="practice"]').click();
    const b = peekBriefing();
    expect(b.businessName).toBe('Northwind');
    expect(b.facts[0]).toMatchObject({ text: 'Draft script: Hello there', provenance: 'assumed' });
    expect(goTo).toHaveBeenCalledWith('smartsales', expect.objectContaining({ source: 'video', businessName: 'Northwind' }));
    m.close();
  });
});
