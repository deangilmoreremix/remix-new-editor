// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, act, waitFor, cleanup, within } from '@testing-library/react';
import { InteractiveLayer, fitRect } from '../editor/InteractiveLayer.jsx';
import { VideoPlayer } from '../editor/components.jsx';
import { PageContext, InteractiveContext } from '../editor/context.js';
import { sanitizeInteractive } from '../interactive/cues.js';
import { renderLandingPage } from '../render.js';
import { defaultConfig } from '../templates.js';
import { hasPreviewVideo, playheadSeconds, seekPreview } from '../interactive/playhead.js';

afterEach(cleanup);

function fakeVideo({ duration = 60 } = {}) {
  const v = document.createElement('video');
  let time = 0; let paused = true; let ended = false;
  Object.defineProperty(v, 'currentTime', { get: () => time, set: (x) => { time = x; v.dispatchEvent(new Event('seeked')); } });
  Object.defineProperty(v, 'duration', { get: () => duration });
  Object.defineProperty(v, 'paused', { get: () => paused });
  Object.defineProperty(v, 'ended', { get: () => ended });
  v.play = vi.fn(() => { paused = false; ended = false; v.dispatchEvent(new Event('play')); return Promise.resolve(); });
  v.pause = vi.fn(() => { paused = true; v.dispatchEvent(new Event('pause')); });
  v.setAttribute('src', 'https://cdn.example/main.mp4');
  document.body.appendChild(v);
  return {
    v,
    tick(t) { time = t; v.dispatchEvent(new Event('timeupdate')); },
    end() { ended = true; paused = true; v.dispatchEvent(new Event('ended')); },
  };
}
const act2 = (fn) => act(() => { fn(); });

const CUES = sanitizeInteractive({
  ctas: [{ id: 'c1', label: 'Book a call', url: 'https://example.com/book', start: 5, end: 10 }],
  hotspots: [{ id: 'h1', label: 'Red shoes', url: 'https://example.com/shoes', start: 2, end: 20, x: 10, y: 10, w: 20, h: 20 }],
  chapters: [{ id: 'k1', t: 0, title: 'Intro' }, { id: 'k2', t: 30, title: 'Pricing' }],
  captions: [{ start: 1, end: 4, text: 'Hello there' }, { start: 31, end: 35, text: 'Our pricing' }],
  branches: [{ id: 'b1', prompt: 'What do you want to see?', start: 15, choices: [{ label: 'Pricing', to: 30 }, { label: 'Features', to: 40 }] }],
  forms: [{ id: 'f1', start: 25, form: { title: 'Quick question', steps: [{ questions: [{ id: 'e', label: 'Email', type: 'email', required: true }] }] } }],
  endScreen: { title: 'Thanks for watching', ctaLabel: 'Get started', ctaUrl: 'https://example.com/start', replayLabel: 'Watch again' },
  playlist: [{ id: 'p1', title: 'Second video', url: 'https://cdn.example/second.mp4' }],
});

function mount(handlers = {}, cues = CUES, opts = {}) {
  const f = fakeVideo();
  const h = { onInteraction: vi.fn(), onCta: vi.fn(), onLead: vi.fn().mockResolvedValue({ error: null }), onFormStart: vi.fn(), ...handlers };
  const utils = render(<InteractiveLayer video={f.v} cues={cues} handlers={h} {...opts} />);
  return { ...f, h, ...utils };
}
const kinds = (h) => h.onInteraction.mock.calls.map(([e]) => `${e.kind}:${e.componentId || ''}`);

describe('InteractiveLayer', () => {
  it('shows a timed button at its start time and hides it after its end time; seeking back shows it again', () => {
    const m = mount();
    expect(screen.queryByText('Book a call')).toBeNull();
    act2(() => m.tick(4.9)); expect(screen.queryByText('Book a call')).toBeNull();
    act2(() => m.tick(5)); expect(screen.getByText('Book a call').getAttribute('href')).toBe('https://example.com/book');
    act2(() => m.tick(10)); expect(screen.queryByText('Book a call')).toBeNull();
    act2(() => m.tick(6)); expect(screen.getByText('Book a call')).toBeTruthy();
    expect(kinds(m.h).filter((k) => k === 'cue_shown:cta-c1')).toHaveLength(1); // counted once per visit
  });

  it('clicking a timed button records cue_click and the existing CTA click', () => {
    const m = mount();
    act2(() => m.tick(6));
    fireEvent.click(screen.getByText('Book a call'));
    expect(kinds(m.h)).toContain('cue_click:cta-c1');
    expect(m.h.onCta).toHaveBeenCalledTimes(1);
  });

  it('hotspots sit at percent coordinates of the picture and record a click; links open in a new tab safely', () => {
    const m = mount();
    act2(() => m.tick(3));
    const hot = document.querySelector('[data-hotspot="h1"]');
    expect(hot.style.left).toBe('10%'); expect(hot.style.width).toBe('20%');
    expect(hot.getAttribute('aria-label')).toBe('Red shoes');
    expect(hot.getAttribute('rel')).toContain('noopener');
    fireEvent.click(hot);
    expect(kinds(m.h)).toContain('cue_click:hot-h1');
    act2(() => m.tick(21)); expect(document.querySelector('[data-hotspot="h1"]')).toBeNull();
  });

  it('chapter click seeks the video, records a seek, and marks the current chapter', () => {
    const m = mount();
    fireEvent.click(screen.getByRole('button', { name: /Pricing/ }));
    expect(m.v.currentTime).toBe(30);
    expect(m.v.play).toHaveBeenCalled();
    const seek = m.h.onInteraction.mock.calls.map(([e]) => e).find((e) => e.kind === 'seek');
    expect(seek).toMatchObject({ from: 0, to: 30 });
    act2(() => m.tick(31));
    expect(screen.getByRole('button', { name: /Pricing/ }).getAttribute('aria-current')).toBe('true');
    expect(screen.getByRole('button', { name: /Intro/ }).getAttribute('aria-current')).toBeNull();
  });

  it('the transcript highlights the line being spoken and a line click seeks to it', () => {
    const m = mount();
    act2(() => m.tick(2));
    expect(screen.getByRole('button', { name: /Hello there/ }).getAttribute('aria-current')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: /Our pricing/ }));
    expect(m.v.currentTime).toBe(31);
  });

  it('a choose-what-to-see prompt pauses at its time and the choice jumps to a time; Escape keeps watching', () => {
    const m = mount();
    act2(() => m.tick(14.8)); act2(() => m.tick(15.1));
    expect(m.v.pause).toHaveBeenCalled();
    const dlg = screen.getByRole('dialog');
    expect(dlg.getAttribute('aria-modal')).toBe('true');
    fireEvent.click(within(dlg).getByRole('button', { name: 'Features' }));
    expect(m.v.currentTime).toBe(40);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(kinds(m.h)).toContain('cue_click:branch-b1');
    // replay: seek back before the cue, cross it again, it asks again; Escape resumes
    act2(() => m.tick(2)); act2(() => m.tick(14.9)); act2(() => m.tick(15.2));
    expect(screen.getByRole('dialog')).toBeTruthy();
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('a seek past a cue does not open it (only a normal play-through does)', () => {
    const m = mount();
    act2(() => m.tick(1)); act2(() => m.tick(50));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('a timed lead form pauses the video, validates, submits through onLead and lets the viewer continue', async () => {
    const m = mount();
    act2(() => m.tick(24.8)); act2(() => m.tick(25.1));
    const dlg = screen.getByRole('dialog');
    expect(m.v.pause).toHaveBeenCalled();
    const email = within(dlg).getByLabelText('Email', { exact: false });
    fireEvent.change(email, { target: { value: 'ann@example.com' } });
    fireEvent.click(within(dlg).getByRole('button', { name: 'Send' }));
    await waitFor(() => expect(m.h.onLead).toHaveBeenCalledWith({ EMAIL: 'ann@example.com' }, { kind: 'lead-form' }));
    expect(m.h.onFormStart).toHaveBeenCalled();
    await waitFor(() => expect(within(screen.getByRole('dialog')).getByRole('button', { name: 'Continue' })).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(m.v.play).toHaveBeenCalled();
  });

  it('the end screen shows when the video ends and replay starts again from 0', () => {
    const m = mount();
    act2(() => m.end());
    const region = screen.getByRole('region', { name: 'End of video' });
    expect(within(region).getByText('Thanks for watching')).toBeTruthy();
    expect(within(region).getByText('Get started').getAttribute('href')).toBe('https://example.com/start');
    fireEvent.click(within(region).getByRole('button', { name: 'Watch again' }));
    expect(m.v.currentTime).toBe(0);
    expect(m.v.play).toHaveBeenCalled();
  });

  it('the playlist switches the video and turns the timed cues off for the other video, then back', () => {
    const m = mount();
    fireEvent.click(screen.getByRole('button', { name: 'Second video' }));
    expect(m.v.getAttribute('src')).toBe('https://cdn.example/second.mp4');
    act2(() => m.tick(6));
    expect(screen.queryByText('Book a call')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'This video' }));
    expect(m.v.getAttribute('src')).toBe('https://cdn.example/main.mp4');
    act2(() => m.tick(6)); expect(screen.getByText('Book a call')).toBeTruthy();
  });

  it('everything interactive is a real button or link (keyboard reachable) with a label', () => {
    const m = mount();
    act2(() => m.tick(6));
    const layerEls = [...document.querySelectorAll('.pk-iv-layer a, .pk-iv-extras button')];
    expect(layerEls.length).toBeGreaterThan(4);
    layerEls.forEach((el) => { expect(el.tabIndex).toBeGreaterThanOrEqual(0); expect((el.textContent || el.getAttribute('aria-label') || '').trim()).not.toBe(''); });
    expect(screen.getByRole('navigation', { name: 'Chapters' })).toBeTruthy();
  });

  it('puts captions on the video as a real TextTrack when the browser supports it', () => {
    const f = fakeVideo();
    const added = [];
    f.v.addTextTrack = vi.fn(() => { const tr = { mode: 'disabled', cues: [], addCue: (c) => added.push(c), removeCue: vi.fn() }; return tr; });
    globalThis.VTTCue = class { constructor(s, e, t) { this.startTime = s; this.endTime = e; this.text = t; } };
    render(<InteractiveLayer video={f.v} cues={CUES} handlers={{}} />);
    expect(f.v.addTextTrack).toHaveBeenCalledWith('subtitles', 'Captions', 'en');
    expect(added.map((c) => c.text)).toEqual(['Hello there', 'Our pricing']);
    delete globalThis.VTTCue;
  });

  it('respects reduced motion (calm class) and sends nothing from the editor preview', () => {
    const orig = globalThis.matchMedia;
    globalThis.matchMedia = () => ({ matches: true, addEventListener() {}, removeEventListener() {} });
    const f = fakeVideo();
    const h = { onInteraction: vi.fn() };
    render(<InteractiveLayer video={f.v} cues={CUES} handlers={h} preview />);
    expect(document.querySelector('.pk-iv-layer').className).toContain('pk-iv--calm');
    act2(() => f.tick(6));
    expect(screen.getByText('Book a call')).toBeTruthy();
    fireEvent.click(screen.getByText('Book a call'));
    expect(h.onInteraction).not.toHaveBeenCalled();
    act2(() => f.tick(14.9)); act2(() => f.tick(15.2));
    expect(screen.queryByRole('dialog')).toBeNull(); // editing: forms and prompts never take over the preview
    expect(hasPreviewVideo()).toBe(true);
    f.v.currentTime = 12.34;
    expect(playheadSeconds()).toBe(12.3);
    expect(seekPreview(3)).toBe(true);
    globalThis.matchMedia = orig;
  });

  it('fitRect puts hotspots on the picture inside letterboxing', () => {
    expect(fitRect(800, 600, 1600, 900)).toEqual({ left: 0, top: 75, width: 800, height: 450 });
    expect(fitRect(300, 600, 1600, 900)).toMatchObject({ left: 0, width: 300 });
    expect(fitRect(0, 0, 10, 10).width).toBe(0);
    expect(fitRect(400, 300, 0, 0)).toEqual({ left: 0, top: 0, width: 400, height: 300 });
  });
});

describe('legacy pages without cues are unchanged', () => {
  const page = { id: 'abcdefgh1', title: 'Legacy', video_url: 'https://cdn.example/v.mp4', config: {} };
  it('the editable-page player renders one plain .pk-video with no interactive nodes', () => {
    const ctx = { page, tokens: {}, handlers: {}, preview: false };
    const { container } = render(<PageContext.Provider value={ctx}><VideoPlayer /></PageContext.Provider>);
    expect(container.children).toHaveLength(1);
    expect(container.firstElementChild.className).toBe('pk-video');
    expect(container.querySelector('[class*="pk-iv"]')).toBeNull();
    const withNull = render(<PageContext.Provider value={ctx}><InteractiveContext.Provider value={null}><VideoPlayer /></InteractiveContext.Provider></PageContext.Provider>);
    expect(withNull.container.innerHTML).toBe(container.innerHTML);
  });
  it('the player gets the layer and the extras block only when cues exist', async () => {
    const ctx = { page, tokens: {}, handlers: {}, preview: false };
    const { container } = render(<PageContext.Provider value={ctx}><InteractiveContext.Provider value={CUES}><VideoPlayer /></InteractiveContext.Provider></PageContext.Provider>);
    await waitFor(() => expect(container.querySelector('.pk-iv-layer')).not.toBeNull());
    expect(container.querySelector('.pk-iv-extras-host')).not.toBeNull();
    await waitFor(() => expect(container.querySelector('.pk-iv-chapters')).not.toBeNull());
  });
  it('the classic renderer produces identical markup with an empty or invalid interactive block', () => {
    const cfg = defaultConfig('clean', { title: 'Legacy' });
    const a = renderLandingPage({ page: { ...page, config: cfg } });
    const b = renderLandingPage({ page: { ...page, config: { ...cfg, interactive: {} } } });
    const c = renderLandingPage({ page: { ...page, config: { ...cfg, interactive: { ctas: [{ label: 'x', url: 'javascript:1' }] } } } });
    expect(b.root.outerHTML).toBe(a.root.outerHTML);
    expect(c.root.outerHTML).toBe(a.root.outerHTML);
    expect(a.root.querySelector('[class*="pk-iv"]')).toBeNull();
    a.destroy(); b.destroy(); c.destroy();
  });
});
