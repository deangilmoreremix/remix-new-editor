import { describe, expect, it } from 'vitest';
import { analyzeSession, scoreMap, scriptAdherence, METRIC_IDS, type CoachSession, type SessionTurn } from '../CoachingEngine';

const rep = (text: string, startMs: number, endMs: number, source: 'voice' | 'typed' = 'voice'): SessionTurn => ({ speaker: 'rep', text, startMs, endMs, source });
const cust = (text: string, startMs: number, endMs: number): SessionTurn => ({ speaker: 'customer', text, startMs, endMs });
const words = (n: number) => Array.from({ length: n }, (_, i) => `word${i}`).join(' ');
const m = (s: CoachSession) => analyzeSession(s).metrics;

describe('coaching engine: timing metrics (measured)', () => {
  it('computes words per minute exactly: 150 words in 60s = 150 wpm', () => {
    const r = m({ turns: [rep(words(150), 0, 60000)] }).wordsPerMinute;
    expect(r.value).toBe(150);
    expect(r.basis).toBe('measured');
    expect(r.score).toBe(100);
    expect(r.evidence[0].atMs).toBe(0);
    expect(r.feedback).toContain('150 words per minute');
  });
  it('does not report a pace for typed answers that took no real time', () => {
    const typed = m({ turns: [rep(words(40), 0, 1500, 'typed')] }).wordsPerMinute;
    expect(typed.score).toBeNull();
    expect(typed.value).toBe(0);
    expect(typed.feedback).toMatch(/typed/i);
    const spoken = m({ turns: [rep(words(40), 0, 1500)] }).wordsPerMinute;
    expect(spoken.score).not.toBeNull();
  });

  it('penalises a pace that is too fast and flags typed input as estimated', () => {
    const fast = m({ turns: [rep(words(240), 0, 60000)] }).wordsPerMinute;
    expect(fast.value).toBe(240);
    expect(fast.score).toBe(0);
    expect(fast.feedback).toMatch(/fast/);
    const typed = m({ turns: [rep(words(150), 0, 60000, 'typed')] }).wordsPerMinute;
    expect(typed.basis).toBe('estimated');
    expect(typed.feedback).toMatch(/typed/);
  });
  it('talk ratio: 30s rep vs 90s customer = 25%', () => {
    const r = m({ turns: [rep(words(10), 0, 30000), cust(words(30), 30000, 120000)] }).talkRatio;
    expect(r.value).toBe(25);
    expect(r.basis).toBe('measured');
    expect(r.detail).toMatchObject({ speakingMs: 30000, listeningMs: 90000 });
    expect(r.feedback).toMatch(/0:30.*1:30/);
  });
  it('counts interruptions when the rep starts before the customer ends', () => {
    const turns = [cust('I think the problem is', 0, 5000), rep('Right, so what we do is', 3000, 6000), cust('ok', 6000, 7000), rep('Fine.', 7500, 8000)];
    const r = m({ turns }).interruptions;
    expect(r.value).toBe(1);
    expect(r.evidence[0].atMs).toBe(3000);
    expect(r.score).toBe(75);
    expect(m({ turns: [cust('hello', 0, 2000), rep('Hi', 2500, 3000)] }).interruptions.value).toBe(0);
  });
  it('counts pauses over 3 seconds and average response time', () => {
    const turns = [cust('Tell me more', 0, 2000), rep('Sure thing now', 7000, 8000), cust('ok then', 8000, 9000), rep('Yes', 9500, 10000)];
    const r = m({ turns }).pauses;
    expect(r.value).toBe(1);
    expect(r.evidence[0].atMs).toBe(2000);
    expect(r.detail).toMatchObject({ averageResponseMs: 2750 });
  });
});

describe('coaching engine: language metrics', () => {
  it('counts known filler words with examples', () => {
    const text = 'Um, so basically we help dentists. Uh, you know, it is actually kind of simple, right? I mean it is literally easy.';
    const r = m({ turns: [rep(text, 0, 20000)] }).fillerWords;
    const counts = (r.detail as { counts: Record<string, number> }).counts;
    expect(counts).toMatchObject({ um: 1, uh: 1, basically: 1, 'you know': 1, actually: 1, 'kind of': 1, right: 1, 'i mean': 1, literally: 1 });
    expect(r.value).toBe(9);
    expect(r.evidence.length).toBeGreaterThan(0);
    expect(r.evidence[0].quote).toMatch(/Um/);
    expect(r.feedback).toContain('9 filler words');
    expect(r.score).toBeLessThan(10);
  });
  it('does not count "like" used as a verb or "right" as an adjective', () => {
    const r = m({ turns: [rep('I would like to show you the right plan, you will like it.', 0, 5000)] }).fillerWords;
    expect(r.value).toBe(0);
    expect(r.score).toBe(100);
    expect(m({ turns: [rep('It was, like, really good and so like amazing.', 0, 5000)] }).fillerWords.value).toBe(2);
  });
  it('detects repeated n-grams', () => {
    const t = 'To be honest with you it works. To be honest with you it saves time. To be honest with you ask anyone.';
    const r = m({ turns: [rep(t, 0, 9000)] }).repetition;
    expect(r.value).toBeGreaterThanOrEqual(1);
    expect(JSON.stringify(r.detail)).toContain('be honest with you');
    expect(r.evidence[0].quote).toContain('3 times');
    expect(m({ turns: [rep('We help dentists grow by explaining implants clearly.', 0, 5000)] }).repetition.value).toBe(0);
  });
  it('counts discovery questions and splits open/closed', () => {
    const t = 'What are you doing today to get new patients? How many calls do you miss? Do you use video? Great.';
    const r = m({ turns: [rep(t, 0, 10000)] }).discoveryQuestions;
    expect(r.value).toBe(2);
    expect(r.detail).toMatchObject({ totalQuestions: 3, openEnded: 2, closedEnded: 1 });
    expect(r.evidence[0].quote).toContain('What are you doing today');
    expect(r.basis).toBe('estimated');
  });
  it('counts customer name and business name usage', () => {
    const s: CoachSession = { customerName: 'Dana Okafor', businessName: 'Bright Smile Dental', turns: [rep('Hi Dana, thanks for taking time. Dana, how is Bright Smile Dental doing?', 0, 6000)] };
    const r = m(s).customerNameUsage;
    expect(r.value).toBe(2);
    expect(r.detail).toMatchObject({ businessNameMentions: 1 });
    expect(m({ ...s, turns: [rep('Hello there, how are you?', 0, 3000)] }).customerNameUsage.value).toBe(0);
    expect(m({ turns: [rep('Hi', 0, 1)] }).customerNameUsage.score).toBeNull();
  });
  it('counts product mentions from provided terms', () => {
    const r = m({ productTerms: ['SmartVideo', 'explainer'], turns: [rep('SmartVideo makes an explainer for each treatment, and SmartVideo edits it.', 0, 6000)] }).productMentions;
    expect(r.value).toBe(3);
    expect(r.basis).toBe('measured');
  });
  it('finds benefit statements', () => {
    const r = m({ turns: [rep('We make clips, which means fewer calls about basics. You will save two hours a week. Our clips are blue.', 0, 8000)] }).benefitStatements;
    expect(r.value).toBe(2);
    expect(r.score).toBe(100);
  });
  it('evaluates pricing context', () => {
    const anchored = m({ turns: [rep('It is $1,600 compared to the cost of one lost patient.', 0, 4000)] }).pricing;
    expect(anchored.score).toBe(100);
    expect(m({ turns: [rep('The price is $1,600.', 0, 4000)] }).pricing.score).toBe(65);
    expect(m({ turns: [rep('We make clips.', 0, 2000)] }).pricing.score).toBeNull();
  });
});

describe('coaching engine: objections, closing, appointments, follow-up', () => {
  const turns: SessionTurn[] = [
    cust('Honestly, it is too expensive for us.', 0, 3000),
    rep('I understand, that is fair. What are you spending to win one new patient today? Which means one clip pays for itself. Does that make sense?', 3500, 12000),
  ];
  it('scores acknowledge / clarify / respond / confirm', () => {
    const r = m({ turns }).objectionHandling;
    expect(r.value).toBe(4);
    expect(r.score).toBe(100);
    expect(r.evidence.some((e) => e.quote.includes('Does that make sense'))).toBe(true);
    const partial = m({ turns: [turns[0], rep('Well it is worth it, our clips save you time.', 3500, 6000)] }).objectionHandling;
    expect(partial.value).toBe(1);
    expect(partial.feedback).toMatch(/Missing: acknowledge, clarify, confirm/);
    expect(m({ turns: [rep('hello', 0, 100)] }).objectionHandling.score).toBeNull();
  });
  it('detects closing attempts, appointment requests and follow-up commitments', () => {
    const t = [rep('Shall we get started with the six-clip set? Are you free Thursday at 10 for a quick walkthrough? I will send the examples tonight and follow up on Friday.', 0, 15000)];
    const r = m({ turns: t });
    expect(r.closingAttempts.value).toBe(1);
    expect(r.appointmentRequests.value).toBe(1);
    expect(r.followUpCommitment.value).toBe(1);
    expect(r.closingAttempts.evidence[0].quote).toContain('Shall we get started');
    const none = m({ turns: [rep('Thanks for your time today.', 0, 3000)] });
    expect([none.closingAttempts.value, none.appointmentRequests.value, none.followUpCommitment.value]).toEqual([0, 0, 0]);
    expect(none.closingAttempts.feedback).toMatch(/never asked/);
  });
});

describe('coaching engine: script adherence and objectives', () => {
  const script = 'Hi Dana, this is Sam. I am not calling to pitch you today. How are you explaining the first ninety days to new clients?';
  it('computes token LCS adherence', () => {
    expect(scriptAdherence('a b c d', 'a x b y c d')).toBe(1);
    expect(scriptAdherence('a b c d', 'd c b a')).toBe(0.25);
    const full = m({ script, turns: [rep(script, 0, 9000)] }).scriptAdherence;
    expect(full.score).toBe(100);
    const half = m({ script, turns: [rep('Hi Dana, this is Sam. I am not calling to pitch you today.', 0, 5000)] }).scriptAdherence;
    expect(half.score).toBeGreaterThan(45);
    expect(half.score).toBeLessThan(65);
    expect(half.feedback).toContain('How are you explaining');
    expect(half.basis).toBe('measured');
    expect(m({ turns: [rep('x y z', 0, 100)] }).scriptAdherence.score).toBeNull();
  });
  it('checks the lesson evaluation criteria with evidence', () => {
    const evaluation = [
      'Opens without pitching in the first twenty seconds.',
      'Asks at least two questions about the buyer’s current situation before offering anything.',
      'Ends with a concrete next step or an honest agreement that it is not a fit.',
      'Quotes a price.',
    ];
    const turns = [
      rep('Hi Dana, I am not pitching. What are you doing today for onboarding? How do clients react?', 0, 9000),
      cust('It is manual.', 9000, 11000),
      rep('Could we schedule a call Thursday at 10 to look at an example?', 11500, 15000),
    ];
    const r = m({ evaluation, turns }).objectiveCompletion;
    const crit = (r.detail as { criteria: Array<{ met: boolean }> }).criteria.map((c) => c.met);
    expect(crit).toEqual([true, true, true, false]);
    expect(r.score).toBe(75);
    expect(r.evidence.length).toBeGreaterThan(0);
  });
});

describe('coaching engine: report', () => {
  const session: CoachSession = {
    customerName: 'Dana', turns: [
      cust('We already have a provider.', 0, 2000),
      rep('Um, I understand, Dana. What is working about them today? We make video clips, which means more booked patients. Can we schedule a call Tuesday?', 2500, 14000),
    ],
  };
  it('has every metric with basis, evidence array and feedback; overall 0-100', () => {
    const rep1 = analyzeSession(session);
    expect(Object.keys(rep1.metrics).sort()).toEqual([...METRIC_IDS].sort());
    for (const id of METRIC_IDS) {
      const x = rep1.metrics[id];
      expect(['measured', 'estimated']).toContain(x.basis);
      expect(Array.isArray(x.evidence)).toBe(true);
      expect(x.feedback.length).toBeGreaterThan(10);
      if (x.score != null) expect(x.evidence.length > 0 || x.value === 0 || id === 'talkRatio').toBe(true);
      for (const e of x.evidence) { expect(e.quote.length).toBeGreaterThan(0); expect(typeof e.atMs).toBe('number'); }
    }
    expect(rep1.overall).toBeGreaterThanOrEqual(0);
    expect(rep1.overall).toBeLessThanOrEqual(100);
    expect(Object.keys(scoreMap(rep1)).length).toBeGreaterThan(8);
  });
  it('is deterministic and handles empty sessions', () => {
    expect(analyzeSession(session)).toEqual(analyzeSession(session));
    const empty = analyzeSession({ turns: [] });
    expect(empty.overall).toBe(0);
    expect(empty.metrics.fillerWords.value).toBe(0);
  });
});
