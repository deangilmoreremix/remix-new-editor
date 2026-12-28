import { describe, it, expect, vi } from 'vitest';
import { LOCAL_TASK_IDS, LOCAL_TASKS, collectFacts, buildLocalMessages, cleanReply, groundingCheck, describeFlags, parseChapters, writeLocalDraft } from '../localWriter.js';
import { templateDraft } from '../localWriterFallback.js';

const contact = { id: 7, firstName: 'Dana', lastName: 'Reed', company: 'Harbor Dental', website: 'harbordental.example', email: 'dana@harbordental.example' };
const research = {
  approved: { businessName: 'Harbor Dental', service: 'family dentistry', city: 'Tampa', industry: 'dental clinic', product: '', offer: 'Free whitening in June', testimonialQuote: 'Great team', testimonialQuoteId: 'q1', testimonialPermission: { q1: false } },
  overrides: {},
};
const NOW = Date.parse('2026-12-01T12:00:00Z');

describe('collectFacts: only approved facts and the contact’s own fields', () => {
  it('uses approved research and contact fields, and reports what it left out', () => {
    const { facts, left } = collectFacts({ contact, research, now: NOW });
    const keys = facts.map((f) => f.key);
    expect(keys).toEqual(expect.arrayContaining(['firstname', 'company', 'businessname', 'service', 'city', 'industry']));
    expect(facts.find((f) => f.key === 'city').from).toBe('research');
    expect(facts.find((f) => f.key === 'firstname').from).toBe('contact');
    // an offer with no end date that was not confirmed, and a quote without permission, are NOT facts
    expect(keys).not.toContain('offer');
    expect(keys).not.toContain('testimonial');
    expect(left.map((l) => l.token)).toEqual(expect.arrayContaining(['offer', 'testimonial', 'product']));
    expect(facts.map((f) => f.value).join(' ')).not.toMatch(/whitening|Great team/);
  });
  it('never includes an unapproved researched value that is not in approved/overrides', () => {
    const rec = { approved: {}, overrides: {}, snapshot: { profile: { city: 'Miami' } } };
    const { facts } = collectFacts({ contact: {}, research: rec, now: NOW });
    expect(facts).toEqual([]);
  });
  it('works with no prospect at all', () => {
    expect(collectFacts({}).facts).toEqual([]);
  });
});

describe('buildLocalMessages', () => {
  const { facts } = collectFacts({ contact, research, now: NOW });
  it('carries the facts and the notes, never the unapproved offer', () => {
    const m = buildLocalMessages('script', { facts, userText: 'I make short videos.' });
    const last = m.at(-1).content;
    expect(last).toContain('Harbor Dental'); expect(last).toContain('Tampa'); expect(last).toContain('I make short videos.');
    expect(JSON.stringify(m)).not.toContain('whitening');
    expect(m[0].role).toBe('system'); expect(m[0].content).toMatch(/ONLY the facts/);
  });
  it('builds every kind, and the transcript kinds carry the transcript', () => {
    for (const k of LOCAL_TASK_IDS) expect(() => buildLocalMessages(k, { facts, transcript: [{ at: '0:00', text: 'Hi.' }] })).not.toThrow();
    expect(buildLocalMessages('chapters', { facts, transcript: [{ at: '0:12', text: 'Pricing talk' }] }).at(-1).content).toContain('0:12 Pricing talk');
    expect(() => buildLocalMessages('nope', {})).toThrow(/Unknown kind/);
  });
  it('asks for no name when the person turns names off', () => {
    expect(buildLocalMessages('intro', { facts, useName: false })[0].content).toMatch(/Do not address the prospect by name/);
  });
  it('has 13 kinds: the 12 on the checklist and the product or service promotion script', () => { expect(LOCAL_TASK_IDS).toHaveLength(13); expect(LOCAL_TASK_IDS).toContain('promo'); });
});

describe('groundingCheck: anything not in the facts is flagged', () => {
  const { facts } = collectFacts({ contact, research, now: NOW });
  const check = (text, extra = {}) => groundingCheck(text, { facts, userText: 'I offer a 60 second video and a 15 minute call.', ...extra });
  it('passes text that uses only the facts and the notes', () => {
    const g = check('Hi {{firstname}}, I made a 60 second video for Harbor Dental in Tampa. Pick a time for a 15 minute call: {{link}}');
    expect(g.flags).toEqual([]); expect(g.ok).toBe(true);
  });
  it('flags a number, a price and a percentage that are not supplied', () => {
    const g = check('We help 200 clinics, charge $49 and raise bookings by 35%.');
    const kinds = g.flags.map((f) => `${f.kind}:${f.text}`);
    expect(kinds).toEqual(expect.arrayContaining(['number:200', 'price:$49', 'price:35%']));
  });
  it('does not flag a number that is in the facts or notes', () => {
    expect(check('A 60 second video and a 15 minute call.').flags).toEqual([]);
  });
  it('flags number words, names and places that were not supplied', () => {
    const g = check('Hello {{firstname}}. Our team in Miami worked with Sunrise Orthodontics for twenty years.');
    const text = g.flags.map((f) => f.text);
    expect(text).toEqual(expect.arrayContaining(['Miami', 'Sunrise', 'Orthodontics', 'twenty']));
  });
  it('flags claims, links and unfilled placeholders', () => {
    const g = check('The best clinic, guaranteed results. See https://example.org or [Insert company] and {{discount}}.');
    const kinds = g.flags.map((f) => f.kind);
    expect(kinds).toEqual(expect.arrayContaining(['claim', 'link']));
    expect(g.flags.map((f) => f.text)).toEqual(expect.arrayContaining(['[Insert company]', '{{discount}}']));
  });
  it('flags a detail the facts never mention', () => {
    expect(check('We do fluoride treatments and root canals.').flags.map((f) => f.text)).toEqual(expect.arrayContaining(['fluoride', 'treatments']));
  });
  it('ignores {{firstname}}, {{link}} and a sentence-initial capital', () => {
    expect(check('Hello {{firstname}}!\n{{link}}').flags).toEqual([]);
  });
  it('does not treat I’m or I’d as a name', () => {
    expect(check('I’m happy and I’d like a call.').flags.map((f) => f.kind)).not.toContain('name');
  });
  it('describeFlags says plainly what was found', () => {
    expect(describeFlags([])).toMatch(/matches the facts/);
    expect(describeFlags([{ text: 'Miami' }, { text: '$49' }])).toMatch(/2 things.*"Miami", "\$49".*Check them/);
  });
});

describe('cleanReply', () => {
  it('removes fences, a lead-in and quotes; keeps one line for single-line kinds; normalises tokens', () => {
    expect(cleanReply('```\nBook a call\n```', 'cta')).toBe('Book a call');
    expect(cleanReply('Here is the headline:\n"A video for you"\nand more', 'headline')).toBe('A video for you');
    expect(cleanReply('Hi {{first_name}}, see [Insert link]', 'message')).toBe('Hi {{firstname}}, see {{link}}');
  });
});

describe('chapters', () => {
  const tr = [{ at: '0:00', text: 'a' }, { at: '0:20', text: 'b' }];
  it('keeps only timestamps that were supplied', () => {
    const p = parseChapters('0:00 Intro\n0:20 Pricing\n9:59 Invented', tr);
    expect(p.chapters).toEqual([{ at: '0:00', title: 'Intro' }, { at: '0:20', title: 'Pricing' }]);
    expect(p.dropped).toEqual(['9:59']);
  });
});

describe('writeLocalDraft', () => {
  const { facts } = collectFacts({ contact, research, now: NOW });
  const input = { facts, userText: 'A 60 second video.', transcript: [{ at: '0:00', text: 'Hi Dana.' }] };
  it('returns the draft with its grounding result and applies nothing', async () => {
    const generate = vi.fn(async () => 'Hi {{firstname}}, we have helped 500 clinics in Miami.');
    const out = await writeLocalDraft('intro', input, { generate });
    expect(generate).toHaveBeenCalledTimes(1);
    expect(out.grounding.ok).toBe(false);
    expect(out.grounding.flags.map((f) => f.text)).toEqual(expect.arrayContaining(['500', 'Miami']));
    expect(out.message).toMatch(/not in your facts/);
    expect(Object.keys(out).sort()).toEqual(['chapters', 'droppedTimestamps', 'grounding', 'message', 'task', 'text']);
  });
  it('refuses empty replies, and transcript kinds without a transcript', async () => {
    await expect(writeLocalDraft('cta', input, { generate: async () => '   ' })).rejects.toThrow(/returned nothing/);
    await expect(writeLocalDraft('summary', { facts }, { generate: async () => 'x' })).rejects.toThrow(/captions first/);
  });
  it('drops made-up chapter times and says so', async () => {
    const out = await writeLocalDraft('chapters', input, { generate: async () => '0:00 Hello\n7:00 Invented' });
    expect(out.chapters).toEqual([{ at: '0:00', title: 'Hello' }]); expect(out.droppedTimestamps).toEqual(['7:00']);
  });
  it('passes the abort signal through', async () => {
    const ac = new AbortController(); let seen;
    await writeLocalDraft('cta', input, { generate: async (_m, o) => { seen = o.signal; return 'Book a call'; }, signal: ac.signal });
    expect(seen).toBe(ac.signal);
  });
});

describe('template fallback (no model)', () => {
  it('writes every kind from fixed templates, with no model', async () => {
    const lines = [{ startMs: 0, endMs: 4000, text: 'Hi Dana, this is for Harbor Dental.' }, { startMs: 20000, endMs: 24000, text: 'Here is the plan.' }, { startMs: 40000, endMs: 44000, text: 'Pick a time.' }];
    for (const k of LOCAL_TASK_IDS) {
      const t = await templateDraft(k, { contact, research, lines, now: NOW });
      expect(typeof t.text).toBe('string');
      if (k !== 'chapters') expect(t.text.length).toBeGreaterThan(0);
    }
  });
  it('uses the script for the approved industry and no unapproved fact', async () => {
    const t = await templateDraft('script', { contact, research, now: NOW });
    expect(t.text.startsWith('[pause]')).toBe(true);
    expect(t.text).not.toMatch(/whitening/);
  });
  it('every task declares what it fills (or null for copy-only)', () => {
    for (const k of LOCAL_TASK_IDS) expect(LOCAL_TASKS[k]).toHaveProperty('fills');
  });
});
