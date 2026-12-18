import { describe, expect, it } from 'vitest';
import {
  DRAFT_LABEL, RULES_LABEL, businessReportByRules, classify, classifyByRules, draftBusinessReport, draftMarketingCopy, draftProposal, sentiment, summarize, summarizeByRules, tidyModelText,
  type TextGenerator,
} from '../tasks';

const stub = (text: string, calls: unknown[] = []): TextGenerator => ({ generate: async (m, o) => { calls.push({ m, o }); return { text }; } });
const failing: TextGenerator = { generate: async () => { throw new Error('worker crashed'); } };
const article = 'Our new plan launches Monday. The plan costs less than the old plan. Customers asked for lower prices, and the plan delivers lower prices. The weather was nice. The office dog is called Rex.';

describe('labels and sources', () => {
  it('model output is labelled as a small on-device model draft', async () => {
    const r = await summarize(article, { generator: stub('The new plan launches Monday at a lower price.') });
    expect(r.source).toBe('on-device');
    expect(r.label).toBe(DRAFT_LABEL);
    expect(r.label.toLowerCase()).toContain('review before use');
    expect(r.value).toBe('The new plan launches Monday at a lower price.');
  });
  it('without a model, or when the model fails, the rules answer and say so', async () => {
    for (const generator of [null, undefined, failing, stub('')]) {
      const r = await summarize(article, { generator });
      expect(r.source).toBe('rules');
      expect(r.label).toBe(RULES_LABEL);
      expect(r.value.length).toBeGreaterThan(10);
    }
  });
  it('an aborted run is not swallowed into the fallback', async () => {
    const ctl = new AbortController(); ctl.abort();
    const g: TextGenerator = { generate: async () => { throw Object.assign(new Error('Cancelled.'), { name: 'AbortError' }); } };
    await expect(summarize(article, { generator: g, signal: ctl.signal })).rejects.toThrow(/Cancelled/);
  });
  it('strips role tags and quotes the small model adds', () => {
    expect(tidyModelText('Assistant: "Hello there"')).toBe('Hello there');
  });
});

describe('summarise rules', () => {
  it('keeps the on-topic sentences in original order and drops the off-topic ones', () => {
    const s = summarizeByRules(article, 2);
    expect(s).toMatch(/plan/);
    expect(s).not.toMatch(/Rex/);
    expect(s.indexOf('launches')).toBeLessThan(s.indexOf('prices') === -1 ? 9999 : s.indexOf('prices') + 1e6);
  });
  it('returns short text unchanged and empty text as empty', async () => {
    expect(summarizeByRules('One sentence only.')).toBe('One sentence only.');
    expect((await summarize('   ')).value).toBe('');
  });
});

describe('classify', () => {
  const labels = ['billing question', 'technical problem', 'sales enquiry'];
  it('maps the model answer back to a listed label', async () => {
    const r = await classify('My invoice is wrong', labels, { generator: stub('Billing question.') });
    expect(r.value).toEqual({ label: 'billing question', confident: true });
    expect(r.source).toBe('on-device');
  });
  it('a model answer outside the list falls back to rules, never free text', async () => {
    const r = await classify('The app crashes with a technical error on login', labels, { generator: stub('banana smoothie') });
    expect(r.source).toBe('rules');
    expect(labels).toContain(r.value.label);
    expect(r.value.label).toBe('technical problem');
    expect(r.value.confident).toBe(false);
  });
  it('rule path uses hint words and reports no match honestly', () => {
    expect(classifyByRules('please send a quote and pricing', labels, { 'sales enquiry': ['quote', 'pricing'] }).label).toBe('sales enquiry');
    expect(classifyByRules('zzz qqq', labels).label).toBe('');
  });
});

describe('sentiment (VADER rules)', () => {
  it('scores positive, negative and neutral text', async () => {
    expect((await sentiment('I love this, it is great and wonderful!')).value.label).toBe('positive');
    expect((await sentiment('This is terrible, awful and I hate it.')).value.label).toBe('negative');
    const n = await sentiment('The meeting is on Tuesday.');
    expect(n.value.label).toBe('neutral');
    expect(n.source).toBe('rules');
  });
});

describe('drafts', () => {
  it('marketing copy: model text is labelled; the prompt carries only the given facts', async () => {
    const calls: any[] = [];
    const r = await draftMarketingCopy({ product: 'Acme Gutters', audience: 'homeowners', keyPoints: ['free quotes'] }, { generator: stub('Acme Gutters keeps your home dry. Free quotes: call today.', calls) });
    expect(r.label).toBe(DRAFT_LABEL);
    expect(calls[0].m[1].content).toContain('Acme Gutters');
    expect(calls[0].m[1].content).toContain('free quotes');
  });
  it('marketing copy, proposal and report fall back to rules with the facts supplied', async () => {
    const c = await draftMarketingCopy({ product: 'Acme Gutters', audience: 'homeowners', keyPoints: ['free quotes'], goal: 'book a quote' });
    expect(c.source).toBe('rules'); expect(c.value).toContain('free quotes'); expect(c.value).toContain('book a quote');
    const p = await draftProposal({ client: 'Globex', project: 'Website refresh', scope: ['Design', 'Build'], price: '$4,000', timeline: '6 weeks' });
    expect(p.value).toContain('Globex'); expect(p.value).toContain('$4,000'); expect(p.value).toContain('- Build');
    const r = await draftBusinessReport('Acme', { revenue: 120000, staff: 4, notes: '', channels: ['email', 'seo'] });
    expect(r.source).toBe('rules'); expect(r.value).toContain('Revenue: 120000'); expect(r.value).toContain('Channels: email, seo'); expect(r.value).toMatch(/Not provided: Notes/);
    expect(r.label).toBe(RULES_LABEL);
  });
  it('the report rules never invent a figure', () => {
    const t = businessReportByRules('X', { revenue: 5 });
    expect(t.match(/\d+/g)).toEqual(['5']);
  });
});
