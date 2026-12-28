import { describe, expect, it } from 'vitest';
import type { BrowserCaps, CompatibilityReport } from '../capabilities';
import { buildMessages, buildSystemPrompt, cleanReply, estimateTokens, type Persona, type Turn } from '../conversation';
import { selectReplyEngine } from '../fallback';
import { getModel } from '../modelRegistry';
import { pickBranch, scriptedCoaching, scriptedReply } from '../scripted';

const persona: Persona = { industry: 'Real estate', objection: 'Too expensive', difficulty: 'hard' };
const t = (speaker: Turn['speaker'], text: string): Turn => ({ speaker, text, time: 0 });

describe('persona + context window', () => {
  it('system prompt carries industry, objection and difficulty tone', () => {
    const p = buildSystemPrompt(persona);
    expect(p).toMatch(/Real estate/); expect(p).toMatch(/Too expensive/); expect(p).toMatch(/blunt/);
    expect(buildSystemPrompt({ ...persona, difficulty: 'easy' })).toMatch(/friendly/);
  });
  it('maps salesperson->user and customer->assistant and starts with a user turn', () => {
    const { messages } = buildMessages(persona, [t('customer', 'Hello?'), t('salesperson', 'Hi, I help agents.')], { contextTokens: 2048, reserveForReply: 100 });
    expect(messages[0].role).toBe('system');
    expect(messages.slice(1).map((m) => m.role)).toEqual(['user']);
  });
  it('drops the oldest turns to fit the token budget but always keeps the latest', () => {
    const long = 'word '.repeat(200);
    const hist: Turn[] = [];
    for (let i = 0; i < 12; i++) hist.push(t(i % 2 ? 'customer' : 'salesperson', `${i} ${long}`));
    hist.push(t('salesperson', 'latest question?'));
    const r = buildMessages(persona, hist, { contextTokens: 700, reserveForReply: 100 });
    expect(r.messages.at(-1)!.content).toBe('latest question?');
    expect(r.dropped).toBeGreaterThan(5);
    expect(r.tokens).toBeLessThanOrEqual(700);
    expect(estimateTokens('abcd')).toBeGreaterThan(1);
  });
  it('cleanReply strips role prefixes/quotes and trailing fragments', () => {
    expect(cleanReply('Customer: "I am not sure about the price. And then it cut o')).toBe('I am not sure about the price.');
    expect(cleanReply('  ok  ')).toBe('ok');
    expect(cleanReply('Here\'s my response for you: "We do not have budget for that right now."')).toBe('We do not have budget for that right now.');
  });
});

describe('scripted fallback', () => {
  it('branches on what the salesperson said', () => {
    expect(pickBranch('How much does it cost per month?')).toBe('price');
    expect(pickBranch('Can we book a demo on Tuesday?')).toBe('close');
    expect(pickBranch('You must buy today only!')).toBe('pushy');
    expect(pickBranch('mm')).toBe('default');
  });
  it('is deterministic, opens with the persona objection, and softens after enough turns', () => {
    const a = scriptedReply(persona, 'It will help your team save time because of automation', 1);
    expect(a).toBe(scriptedReply(persona, 'It will help your team save time because of automation', 1));
    expect(a).toMatch(/Budget is tight/);
    expect(scriptedReply({ ...persona, difficulty: 'easy' }, 'It will help you because it saves time', 4)).toMatch(/reasonable case/);
    expect(scriptedReply(persona, 'It will help you because it saves time', 4)).not.toMatch(/reasonable case/);
  });
  it('coaching rules flag missing questions and long turns', () => {
    expect(scriptedCoaching(['Buy it. It is great.'])[0]).toMatch(/no questions/);
    expect(scriptedCoaching(['What is your budget?'])[0]).toMatch(/asked 1 question/);
    expect(scriptedCoaching(['word '.repeat(60)])[1]).toMatch(/long/);
  });
});

const caps = (mem: number | null): BrowserCaps => ({ deviceMemoryGB: mem } as BrowserCaps);
const report = (verdict: CompatibilityReport['verdict']): CompatibilityReport => ({ verdict, device: verdict === 'unsupported' ? null : 'wasm', headline: '', reasons: ['why not'] });
const model = getModel('smollm2-135m')!;

describe('engine selection (fallback)', () => {
  const ok = { caps: caps(8), report: report('slow'), model, modelReady: true, declined: false, failed: null };
  it('uses the local LLM only when supported, loaded and healthy', () => {
    expect(selectReplyEngine(ok).engine).toBe('local-llm');
  });
  it.each([
    ['unsupported device', { report: report('unsupported') }, /why not/],
    ['low memory', { caps: caps(1) }, /Low device memory/],
    ['download declined', { declined: true, modelReady: false }, /No model downloaded/],
    ['model not loaded yet', { modelReady: false }, /not loaded yet/],
    ['load/generation failed', { failed: 'oom' }, /failed \(oom\)/],
  ])('%s => scripted with a reason', (_n, over, re) => {
    const c = selectReplyEngine({ ...ok, ...(over as object) });
    expect(c.engine).toBe('scripted');
    expect(c.reason).toMatch(re as RegExp);
  });
  it('failure beats everything else', () => {
    expect(selectReplyEngine({ ...ok, failed: 'x' }).engine).toBe('scripted');
  });
});
