// @vitest-environment jsdom
/**
 * The links between SmartSales AI and the studios around it:
 *   - Lead Finder's "Practice sales call" (record id + name only),
 *   - the personalization hub's "Practice selling this video" (profile id + name),
 *   - the approved-pitch hand-off into Video Outreach.
 * These tests check the URL contract, the target extraction (never invents an id), and the hand-off's single-use semantics.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../lib/studioChrome.js', () => ({ mountStudioChrome: vi.fn() }));
vi.mock('../lib/routeUrl.js', () => ({ goTo: vi.fn() }));
vi.mock('../features/personalization/lib/apiAuth.ts', () => ({ installPersonalizationApiAuth: vi.fn() }));

import { goTo } from '../lib/routeUrl.js';
import { peekBriefing, clearBriefing } from '../lib/smartsales/briefing.ts';
import { practiceTargetFor, leadPracticeParams, videoPracticeParams, videoPracticeProfile } from '../lib/smartsalesLinks.js';
import { savePitch, peekPitch, takePitch, clearPitch, subscribe, MAX_PITCH_LENGTH } from '../lib/smartsalesHandoff.js';

const flush = async (n = 5) => { for (let i = 0; i < n; i++) await new Promise((r) => setTimeout(r, 0)); };

beforeEach(() => {
  localStorage.clear();
  goTo.mockReset();
});
afterEach(() => { vi.unstubAllGlobals(); });

describe('Lead Finder -> SmartSales AI', () => {
  it('takes the record id and business name without inventing either', () => {
    expect(practiceTargetFor({ id: 'lead_7', business: { name: 'Northwind Dental' } })).toEqual({ id: 'lead_7', name: 'Northwind Dental' });
    expect(practiceTargetFor({ lead_id: 42, business: { place_id: 'pl_1', name: 'Acme' } })).toEqual({ id: '42', name: 'Acme' });
    expect(practiceTargetFor({ business: { name: 'Acme' } })).toEqual({ id: null, name: 'Acme' });
    expect(practiceTargetFor({})).toEqual({ id: null, name: null });
  });

  it('builds the documented URL params, omitting ids that do not exist', () => {
    expect(leadPracticeParams({ id: 'lead_7', business: { name: 'Northwind' } })).toEqual({
      intent: 'practice',
      source: 'leadfinder',
      businessId: 'lead_7',
      businessName: 'Northwind',
    });
    expect(leadPracticeParams({ business: { name: 'Northwind' } })).toEqual({
      intent: 'practice',
      source: 'leadfinder',
      businessName: 'Northwind',
    });
  });

  it('renders one Practice sales call action per saved lead and sends its id to the studio', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ leads: [{ id: 'lead_9', stage: 'New', business: { name: 'Bright Smile Dental', category: 'Dentist' } }] }),
    })));
    const { LeadFinderStudio } = await import('../components/LeadFinderStudio.js');
    const page = LeadFinderStudio();
    document.body.appendChild(page);
    await flush();

    const button = page.querySelector('[data-practice-call]');
    expect(button).not.toBeNull();
    expect(button.textContent).toMatch(/Practice sales call/i);
    button.click();
    expect(goTo).toHaveBeenCalledWith('smartsales', {
      intent: 'practice',
      source: 'leadfinder',
      businessId: 'lead_9',
      businessName: 'Bright Smile Dental',
    });
    page.remove();
  });

  it('saves the listing facts as a local briefing (labelled discovered) before navigating, and contacts no one', async () => {
    clearBriefing();
    const fetchMock = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ leads: [{ id: 'lead_9', stage: 'New', business: { name: 'Bright Smile Dental', category: 'Dentist', city: 'Leeds', website: 'https://bright.example' } }] }),
    }));
    vi.stubGlobal('fetch', fetchMock);
    const { LeadFinderStudio } = await import('../components/LeadFinderStudio.js');
    const page = LeadFinderStudio();
    document.body.appendChild(page);
    await flush();
    const callsBefore = fetchMock.mock.calls.length;
    page.querySelector('[data-practice-call]').click();
    const saved = peekBriefing();
    expect(saved).toMatchObject({ source: 'leadfinder', businessName: 'Bright Smile Dental', businessId: 'lead_9' });
    expect(saved.facts.length).toBeGreaterThan(0);
    expect(saved.facts.every((f) => f.provenance === 'discovered')).toBe(true);
    expect(goTo).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls.length).toBe(callsBefore);
    clearBriefing();
    page.remove();
  });
});

describe('personalized video -> SmartSales AI', () => {
  it('carries the profile id as both businessId and videoId, and the business name', () => {
    expect(videoPracticeParams({ id: 'prof_3', businessName: 'Northwind Dental' })).toEqual({
      intent: 'practice',
      source: 'video',
      businessId: 'prof_3',
      videoId: 'prof_3',
      businessName: 'Northwind Dental',
    });
    expect(videoPracticeParams({ businessName: 'Only a name' })).toEqual({
      intent: 'practice',
      source: 'video',
      businessName: 'Only a name',
    });
  });

  it('keeps a real business id and a real project id apart when the surface has both', () => {
    expect(videoPracticeParams({ businessId: 'client_42', videoId: 'project_9', businessName: 'Northwind Dental' })).toEqual({
      intent: 'practice',
      source: 'video',
      businessId: 'client_42',
      videoId: 'project_9',
      businessName: 'Northwind Dental',
    });
  });

  it('sends a project id without inventing a business id for it', () => {
    expect(videoPracticeParams({ videoId: 'project_9', businessName: 'Northwind Dental' })).toEqual({
      intent: 'practice',
      source: 'video',
      videoId: 'project_9',
      businessName: 'Northwind Dental',
    });
  });

  it('builds a profile from only the ids a personalized-video surface really holds', () => {
    expect(videoPracticeProfile({ clientId: 'client_42', videoId: 'project_9', businessName: 'Northwind Dental' })).toEqual({
      id: 'client_42',
      businessId: 'client_42',
      videoId: 'project_9',
      businessName: 'Northwind Dental',
    });
    // A profile id alone keeps the documented single-id contract.
    expect(videoPracticeProfile({ clientId: 'client_42', businessName: 'Northwind Dental' })).toEqual({
      id: 'client_42',
      businessId: 'client_42',
      businessName: 'Northwind Dental',
    });
    expect(videoPracticeProfile({ videoId: 'project_9', businessName: 'Northwind Dental' })).toEqual({
      videoId: 'project_9',
      businessName: 'Northwind Dental',
    });
    expect(videoPracticeProfile({ businessName: 'Only a name' })).toEqual({ businessName: 'Only a name' });
    expect(videoPracticeProfile({ clientId: ' ', videoId: '', businessName: '  ' })).toEqual({});
    expect(videoPracticeProfile()).toEqual({});
  });
});

describe('approved pitch hand-off', () => {
  const pitch = { text: 'Hi Dana, I recorded this for Northwind…', businessName: 'Northwind', score: 74 };

  it('saves, peeks and takes a pitch exactly once', () => {
    const saved = savePitch(pitch);
    expect(saved).toMatchObject({ v: 1, text: pitch.text, businessName: 'Northwind', score: 74 });
    expect(peekPitch()).toMatchObject({ text: pitch.text });
    expect(takePitch()).toMatchObject({ text: pitch.text });
    expect(peekPitch()).toBeNull();
    expect(takePitch()).toBeNull();
  });

  it('refuses empty, non-string and oversized text, and caps what it stores', () => {
    expect(savePitch({ text: '   ' })).toBeNull();
    expect(savePitch({ text: 42 })).toBeNull();
    expect(savePitch()).toBeNull();
    const long = savePitch({ text: 'x'.repeat(MAX_PITCH_LENGTH + 5000) });
    expect(long.text.length).toBe(MAX_PITCH_LENGTH);
  });

  it('treats a corrupt or foreign payload as no pitch', () => {
    localStorage.setItem('smartsales.pitch.v1', '{not json');
    expect(peekPitch()).toBeNull();
    localStorage.setItem('smartsales.pitch.v1', JSON.stringify({ v: 2, text: 'old' }));
    expect(peekPitch()).toBeNull();
    localStorage.setItem('smartsales.pitch.v1', JSON.stringify({ v: 1, text: '' }));
    expect(peekPitch()).toBeNull();
  });

  it('notifies subscribers on save and clear, and stops after unsubscribe', () => {
    const seen = [];
    const off = subscribe((p) => seen.push(p ? p.text : null));
    savePitch({ text: 'first' });
    clearPitch();
    off();
    savePitch({ text: 'ignored' });
    expect(seen).toEqual(['first', null]);
  });

  it('clamps a score into 0..100 and drops unknown provenance fields', () => {
    const saved = savePitch({ text: 'pitch', score: 140, secret: 'should not persist', sessionId: 's1' });
    expect(saved.score).toBe(100);
    expect(saved).not.toHaveProperty('secret');
    expect(JSON.parse(localStorage.getItem('smartsales.pitch.v1'))).not.toHaveProperty('secret');
  });
});
