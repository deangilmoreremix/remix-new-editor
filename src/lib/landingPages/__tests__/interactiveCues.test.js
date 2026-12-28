import { describe, it, expect } from 'vitest';
import {
  sanitizeInteractive, activeAt, isActiveAt, chapterAt, crossed, clampTime, nextStart, buildVtt, parseVtt, captionAt, httpsUrl,
} from '../interactive/cues.js';
import { sanitizeConfig, sanitizeEditorData, defaultConfig } from '../templates.js';
import { createInteractionQueue, cleanInteraction } from '../interactive/interactionQueue.js';

const cues = () => sanitizeInteractive({
  ctas: [{ id: 'a', label: 'Book', url: 'https://example.com/book', start: 5, end: 10 }, { id: 'b', label: 'Always after 20', url: 'https://example.com', start: 20 }],
  chapters: [{ t: 30, title: 'Pricing' }, { t: 0, title: 'Intro' }],
});

describe('cue timing', () => {
  it('is active from start up to (not including) end, and "end 0" runs to the end of the video', () => {
    const [a, b] = cues().ctas;
    expect(isActiveAt(a, 4.99)).toBe(false);
    expect(isActiveAt(a, 5)).toBe(true);
    expect(isActiveAt(a, 9.99)).toBe(true);
    expect(isActiveAt(a, 10)).toBe(false);
    expect(isActiveAt(b, 19)).toBe(false);
    expect(isActiveAt(b, 9999)).toBe(true);
    expect(isActiveAt(a, NaN)).toBe(false);
  });
  it('seek: the same time always gives the same answer, forwards or backwards', () => {
    const c = cues().ctas;
    const at = (t) => activeAt(c, t).map((x) => x.id);
    expect(at(7)).toEqual(['a']);
    expect(at(25)).toEqual(['b']);
    expect(at(7)).toEqual(['a']); // seek back: shows again
    expect(at(12)).toEqual([]);
  });
  it('replay: after the end, time 0 starts over and the early cue is waiting again', () => {
    const c = cues().ctas;
    expect(activeAt(c, 99).map((x) => x.id)).toEqual(['b']);
    expect(activeAt(c, 0)).toEqual([]);
    expect(activeAt(c, 5.2).map((x) => x.id)).toEqual(['a']);
  });
  it('chapters are sorted and the current one is the last that started', () => {
    const ch = cues().chapters;
    expect(ch.map((c) => c.title)).toEqual(['Intro', 'Pricing']);
    expect(chapterAt(ch, 0)?.title).toBe('Intro');
    expect(chapterAt(ch, 29.9)?.title).toBe('Intro');
    expect(chapterAt(ch, 30)?.title).toBe('Pricing');
    expect(chapterAt([{ id: 'x', t: 5, title: 'Late' }], 1)).toBeNull();
  });
  it('crossed fires on a normal tick forward but not on a seek past the start or a seek back', () => {
    const f = { start: 10 };
    expect(crossed(f, 9.8, 10.1)).toBe(true);
    expect(crossed(f, 3, 30)).toBe(false);
    expect(crossed(f, 12, 9)).toBe(false);
    expect(crossed(f, -1, 10)).toBe(false);
  });
  it('clampTime keeps a jump inside the video', () => {
    expect(clampTime(500, 60)).toBeLessThan(60);
    expect(clampTime(-3, 60)).toBe(0);
    expect(clampTime('x', 60)).toBe(0);
    expect(clampTime(12, NaN)).toBe(12);
  });
  it('nextStart finds the next timed cue', () => {
    expect(nextStart(cues(), 6)).toBe(20);
    expect(nextStart(cues(), 100)).toBeNull();
  });
});

describe('captions and WebVTT', () => {
  const caps = [{ start: 1, end: 3, text: 'Hello there' }, { start: 3, end: 6.5, text: 'Welcome --> back' }];
  it('builds and parses WebVTT round trip, tags stripped', () => {
    const vtt = buildVtt(caps);
    expect(vtt.startsWith('WEBVTT')).toBe(true);
    expect(vtt).toContain('00:00:01.000 --> 00:00:03.000');
    expect(vtt.match(/-->/g)).toHaveLength(2); // the arrow inside the text is neutralised
    const back = parseVtt(vtt);
    expect(back).toHaveLength(2);
    expect(back[0]).toMatchObject({ start: 1, end: 3, text: 'Hello there' });
    expect(parseVtt('WEBVTT\n\n00:00:01.000 --> 00:00:02.000\n<b>Hi</b> <script>x</script>')[0].text).toBe('Hi x');
    expect(parseVtt('garbage')).toEqual([]);
  });
  it('captionAt finds the line being spoken', () => {
    expect(captionAt(caps, 2)?.text).toBe('Hello there');
    expect(captionAt(caps, 0.5)).toBeNull();
    expect(captionAt(caps, 6.5)).toBeNull();
  });
});

describe('sanitising', () => {
  it('returns null for nothing usable, so a page without cues has no interactive key', () => {
    expect(sanitizeInteractive(null)).toBeNull();
    expect(sanitizeInteractive({})).toBeNull();
    expect(sanitizeInteractive({ ctas: [{ label: 'x', url: 'javascript:alert(1)' }] })).toBeNull();
    expect(sanitizeInteractive([])).toBeNull();
  });
  it('allows only https links (not http, mailto, tel, javascript or data)', () => {
    for (const u of ['http://a.com', 'mailto:a@b.co', 'tel:+15551234567', 'javascript:alert(1)', 'data:text/html,<b>', '//evil.com', 'HTTPS://ok.example/x']) {
      const r = sanitizeInteractive({ ctas: [{ label: 'x', url: u }] });
      if (u.startsWith('HTTPS')) expect(r.ctas[0].url).toBe(u); else expect(r).toBeNull();
    }
    expect(httpsUrl('https://a.com/' + 'x'.repeat(3000))).toBe('');
  });
  it('clips and cleans text, drops unknown fields and clamps numbers and percentages', () => {
    const r = sanitizeInteractive({
      ctas: [{ id: 'bad id!<>', label: `  ${'L'.repeat(200)}\u0007 `, url: 'https://a.com', start: -5, end: 'abc', onclick: 'evil()', html: '<img src=x onerror=1>' }],
      hotspots: [{ label: 'Hot', url: 'https://a.com', x: 150, y: -4, w: 500, h: 0, start: 3 }],
    });
    expect(r.ctas[0].label).toHaveLength(60);
    expect(r.ctas[0].label.includes('\u0007')).toBe(false);
    expect(r.ctas[0].id).toBe('badid');
    expect(r.ctas[0].start).toBe(0);
    expect(r.ctas[0].end).toBe(0);
    expect(Object.keys(r.ctas[0]).sort()).toEqual(['end', 'id', 'label', 'start', 'style', 'url']);
    const h = r.hotspots[0];
    expect(h.x).toBe(100); expect(h.y).toBe(0);
    expect(h.x + h.w).toBeLessThanOrEqual(102);
    expect(h.w).toBeGreaterThanOrEqual(2); expect(h.h).toBeGreaterThanOrEqual(2);
  });
  it('keeps text as text: markup in a label is stored as plain characters (rendering escapes it)', () => {
    const r = sanitizeInteractive({ ctas: [{ label: '<img src=x onerror=alert(1)>', url: 'https://a.com' }] });
    expect(r.ctas[0].label).toBe('<img src=x onerror=alert(1)>'); // never injected: React renders it as text
  });
  it('caps the number of cues, makes ids unique, and a branch needs two choices', () => {
    const many = Array.from({ length: 50 }, (_, i) => ({ id: 'same', label: `B${i}`, url: 'https://a.com' }));
    const r = sanitizeInteractive({ ctas: many, branches: [{ prompt: 'Q', choices: [{ label: 'only one', to: 5 }] }, { prompt: 'Q2', start: 4, choices: [{ label: 'A', to: 9 }, { label: 'B', to: 99999999 }] }] });
    expect(r.ctas.length).toBe(8);
    expect(new Set(r.ctas.map((c) => c.id)).size).toBe(8);
    expect(r.branches).toHaveLength(1);
    expect(r.branches[0].choices[1].to).toBe(86400);
  });
  it('end screen link must be https and the label needs one; playlist needs https videos', () => {
    expect(sanitizeInteractive({ endScreen: { title: 'Bye', ctaLabel: 'Go', ctaUrl: 'http://x.com' } }).endScreen.ctaUrl).toBe('');
    expect(sanitizeInteractive({ endScreen: { ctaLabel: 'Go', ctaUrl: 'http://x.com' } })).toBeNull();
    expect(sanitizeInteractive({ playlist: [{ title: 'a', url: 'http://x.com/v.mp4' }, { title: 'b', url: 'https://x.com/v.mp4', poster: 'javascript:1' }] }).playlist).toEqual([{ id: 'p1', title: 'b', url: 'https://x.com/v.mp4', poster: '' }]);
  });
  it('never carries private contact data or unknown keys', () => {
    const r = sanitizeInteractive({ ctas: [{ label: 'x', url: 'https://a.com', webhook: 'https://hook.example', email: 'owner@example.com' }], webhook: 'https://h.example', notifyEmail: 'a@b.co' });
    expect(JSON.stringify(r)).not.toMatch(/hook|owner@|notifyEmail/);
  });
});

describe('page config', () => {
  it('a legacy config (no cues) has no interactive key and sanitises exactly as before', () => {
    const legacy = defaultConfig('clean', { title: 'T' });
    const out = sanitizeConfig(legacy);
    expect('interactive' in out).toBe(false);
    expect(sanitizeConfig({ ...legacy, interactive: {} })).toEqual(out);
    expect(sanitizeConfig({ ...legacy, interactive: { ctas: [{ label: 'x', url: 'http://no' }] } })).toEqual(out);
    expect(sanitizeConfig(out)).toEqual(out);
  });
  it('keeps sanitised cues in the config and in editor root props, and drops empty ones', () => {
    const cfg = sanitizeConfig({ ...defaultConfig('clean'), interactive: { ctas: [{ label: 'Go', url: 'https://a.com', start: 3 }, { label: 'bad', url: 'ftp://a' }] } });
    expect(cfg.interactive.ctas).toHaveLength(1);
    const data = sanitizeEditorData({ content: [{ type: 'Hero', props: {} }], root: { props: { accent: '#fff', interactive: { ctas: [{ label: 'Go', url: 'https://a.com' }, { label: 'x', url: 'javascript:1' }] } } } });
    expect(data.root.props.interactive.ctas).toHaveLength(1);
    expect(data.root.props.accent).toBe('#fff');
    const none = sanitizeEditorData({ content: [{ type: 'Hero', props: {} }], root: { props: { interactive: { ctas: [] } } } });
    expect('interactive' in none.root.props).toBe(false);
    const legacy = sanitizeEditorData({ content: [{ type: 'Hero', props: {} }], root: { props: { accent: '#fff' } } });
    expect(legacy.root.props).toEqual({ accent: '#fff' });
  });
});

describe('interaction queue', () => {
  it('keeps only allow-listed kinds and fields, never typed values', () => {
    expect(cleanInteraction({ kind: 'lead', componentId: 'x' })).toBeNull();
    const e = cleanInteraction({ kind: 'cue_click', componentId: 'cta-a', value: 12.34, email: 'a@b.co', typed: 'secret', from: 1, to: -5 });
    expect(e).toMatchObject({ kind: 'cue_click', componentId: 'cta-a', value: 12.3, from: 1 });
    expect(e.to).toBeUndefined();
    expect(JSON.stringify(e)).not.toMatch(/secret|a@b\.co/);
    expect(cleanInteraction({ kind: 'cue_click', componentId: 'bad id<>' }).componentId).toBeUndefined();
  });
  it('batches, flushes on size, on demand and on the timer', () => {
    const sent = [];
    let fn = null;
    const q = createInteractionQueue({ send: (b) => sent.push(b), max: 3, setTimer: (f) => { fn = f; return 1; }, clearTimer: () => { fn = null; } });
    q.push({ kind: 'cue_shown', componentId: 'a' }); q.push({ kind: 'cue_shown', componentId: 'b' });
    expect(sent).toHaveLength(0);
    q.push({ kind: 'cue_shown', componentId: 'c' });
    expect(sent).toHaveLength(1); expect(sent[0]).toHaveLength(3);
    q.push({ kind: 'seek', from: 1, to: 2 }, { now: true });
    expect(sent).toHaveLength(2);
    q.push({ kind: 'cue_shown', componentId: 'd' });
    fn?.();
    expect(sent).toHaveLength(3);
    expect(sent.flat().every((e) => /^[A-Za-z0-9_-]{6,40}$/.test(e.eventId))).toBe(true);
  });
});
