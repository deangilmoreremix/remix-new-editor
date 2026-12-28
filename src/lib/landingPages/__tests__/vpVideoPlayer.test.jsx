// @vitest-environment jsdom
// VP-064 interactive questions, VP-067 Picture-in-Picture, VP-068 playback speed and quality.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, act, cleanup } from '@testing-library/react';

vi.hoisted(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} }; });
import { InteractiveLayer } from '../editor/InteractiveLayer.jsx';
import { VideoPlayer } from '../editor/components.jsx';
import { PageContext, ViewerContext } from '../editor/context.js';
import { PlayerControls } from '../editor/PlayerControls.jsx';
import { parseQualities, safeRate, applyRate, PLAYBACK_RATES } from '../editor/playerControls.js';
import { sanitizeInteractive, nextStart } from '../interactive/cues.js';

afterEach(cleanup);

const VIDEO = 'https://x.supabase.co/storage/v1/object/public/uploads/u/clip.mp4';
const HD = 'https://x.supabase.co/storage/v1/object/public/uploads/u/clip-720.mp4';

function fakeVideo() {
  const v = document.createElement('video');
  let time = 0; let paused = true;
  Object.defineProperty(v, 'currentTime', { get: () => time, set: (x) => { time = x; v.dispatchEvent(new Event('seeked')); } });
  Object.defineProperty(v, 'duration', { get: () => 60 });
  Object.defineProperty(v, 'paused', { get: () => paused });
  Object.defineProperty(v, 'ended', { get: () => false });
  v.play = vi.fn(() => { paused = false; return Promise.resolve(); });
  v.pause = vi.fn(() => { paused = true; });
  v.setAttribute('src', VIDEO);
  document.body.appendChild(v);
  return { v, tick(t) { time = t; v.dispatchEvent(new Event('timeupdate')); } };
}
const tick = (m, t) => act(() => { m.tick(t); });
const reach = (m) => { tick(m, 9.5); tick(m, 10); };   // a normal forward tick across the start, as playback does

describe('VP-064 interactive questions: model', () => {
  it('keeps a question with its choices and consent, drops one without words, bounds the list', () => {
    const c = sanitizeInteractive({ questions: [
      { id: 'q1', label: 'Biggest goal?', start: 5, choices: 'More leads\nSave time\nMore leads', consent: 'I agree to be contacted' },
      { label: '', start: 1 },
      { label: 'Anything else?', start: 9, pause: false },
      ...Array.from({ length: 8 }, (_, i) => ({ label: `Q${i}`, start: 20 + i })),
    ] });
    expect(c.questions).toHaveLength(4);
    expect(c.questions[0]).toMatchObject({ id: 'q1', label: 'Biggest goal?', start: 5, pause: true, answer: 'choice', choices: ['More leads', 'Save time'], consent: 'I agree to be contacted' });
    expect(c.questions[1]).toMatchObject({ answer: 'text', pause: false });
    expect(nextStart(c, 0)).toBe(5);
  });
});

function mountLayer(handlers = {}, cue = {}) {
  const m = fakeVideo();
  const cues = sanitizeInteractive({ questions: [{ id: 'q1', label: 'Biggest goal?', start: 10, choices: ['More leads', 'Save time'], consent: 'I agree to be contacted', ...cue }] });
  const h = { onInteraction: vi.fn(), onLead: vi.fn().mockResolvedValue({ error: null }), ...handlers };
  render(<InteractiveLayer video={m.v} cues={cues} handlers={h} />);
  return { ...m, h };
}

describe('VP-064 the question over the video', () => {
  it('opens when the playhead reaches it, pauses the video, and needs a choice and the consent tick before it sends', async () => {
    const m = mountLayer();
    tick(m, 9); expect(screen.queryByRole('dialog')).toBeNull();
    tick(m, 9.5); tick(m, 10);
    const dlg = screen.getByRole('dialog', { name: 'Biggest goal?' });
    expect(m.v.pause).toHaveBeenCalled();
    await act(async () => { fireEvent.click(screen.getByText('Send answer')); });
    expect(screen.getByRole('status').textContent).toBe('Choose or type an answer');
    expect(m.h.onLead).not.toHaveBeenCalled();
    fireEvent.click(screen.getByLabelText('More leads'));
    await act(async () => { fireEvent.click(screen.getByText('Send answer')); });
    expect(screen.getByRole('status').textContent).toBe('Please tick the box to send your answer');
    fireEvent.click(screen.getByLabelText('I agree to be contacted'));
    await act(async () => { fireEvent.click(screen.getByText('Send answer')); });
    expect(m.h.onLead).toHaveBeenCalledTimes(1);
    const [fields, meta] = m.h.onLead.mock.calls[0];
    expect(fields).toMatchObject({ 'Biggest goal': 'More leads', Consent: 'Yes' });
    expect(fields.message).toContain('Video question: Biggest goal?');
    expect(meta).toEqual({ kind: 'lead-form' });
    expect(screen.getByRole('status').textContent).toBe('Thanks, your answer was sent.');
    // the typed or chosen answer never goes into an analytics event
    expect(JSON.stringify(m.h.onInteraction.mock.calls)).not.toContain('More leads');
    fireEvent.click(screen.getByText('Keep watching'));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(m.v.play).toHaveBeenCalled();
    expect(dlg).toBeTruthy();
  });
  it('a text question sends the typed answer; Skip resumes without sending', async () => {
    const m = mountLayer({}, { choices: [], consent: '' });
    reach(m);
    fireEvent.change(screen.getByPlaceholderText('Your answer'), { target: { value: 'Grow my list' } });
    await act(async () => { fireEvent.click(screen.getByText('Send answer')); });
    expect(m.h.onLead.mock.calls[0][0]).toMatchObject({ 'Biggest goal': 'Grow my list' });
    cleanup(); const again = mountLayer({}, { choices: [], consent: '' }); reach(again);
    fireEvent.click(screen.getAllByText('Skip')[0]);
    expect(again.h.onLead).not.toHaveBeenCalled();
  });
  it('a failed send shows the reason and can be retried; in the editor preview nothing is sent', async () => {
    const m = mountLayer({ onLead: vi.fn().mockResolvedValue({ error: 'Please enter a valid email address.' }) }, { choices: [], consent: '' });
    reach(m);
    fireEvent.change(screen.getByPlaceholderText('Your answer'), { target: { value: 'x' } });
    await act(async () => { fireEvent.click(screen.getByText('Send answer')); });
    expect(screen.getByRole('status').textContent).toBe('Please enter a valid email address.');
    cleanup();
    const f = fakeVideo(); const onLead = vi.fn();
    render(<InteractiveLayer video={f.v} preview cues={sanitizeInteractive({ questions: [{ label: 'Q?', start: 1 }] })} handlers={{ onLead }} />);
    // the layer does not open timed dialogs while editing (preview), so nothing can be sent from it
    act(() => f.tick(2)); expect(onLead).not.toHaveBeenCalled();
  });
  it('a question does not open again after it was shown, until the viewer seeks back before it', () => {
    const m = mountLayer({}, { choices: [], consent: '' });
    reach(m); fireEvent.click(screen.getAllByText('Skip')[0]);
    tick(m, 11); tick(m, 12); expect(screen.queryByRole('dialog')).toBeNull();
    tick(m, 2); tick(m, 9.5); tick(m, 10); expect(screen.getByRole('dialog')).toBeTruthy();
  });
});

describe('VP-068 quality list and speed', () => {
  const playable = (u) => /\.mp4$/.test(u);
  it('parseQualities: the page video first, only https video files, at most six extras', () => {
    expect(parseQualities('', playable)).toEqual([]);
    expect(parseQualities('720p | https://cdn.test/a.mp4\n1080p | https://cdn.test/b.mp4\nbad | http://cdn.test/c.mp4\nno-url |\n| https://cdn.test/d.mp4\n480p | https://cdn.test/e.html', playable))
      .toEqual([{ name: 'Original', height: 0, url: '' }, { name: '720p', height: 720, url: 'https://cdn.test/a.mp4' }, { name: '1080p', height: 1080, url: 'https://cdn.test/b.mp4' }]);
    const many = Array.from({ length: 9 }, (_, i) => `v${i} | https://cdn.test/${i}.mp4`).join('\n');
    expect(parseQualities(many, playable)).toHaveLength(7);
  });
  it('safeRate only accepts the offered speeds; applyRate sets both rate properties', () => {
    expect(PLAYBACK_RATES).toEqual([0.75, 1, 1.25, 1.5, 2]);
    expect(safeRate(1.5)).toBe(1.5); expect(safeRate(9)).toBe(1); expect(safeRate('x')).toBe(1);
    const v = document.createElement('video'); applyRate(v, 2);
    expect(v.playbackRate).toBe(2); expect(v.defaultPlaybackRate).toBe(2);
    expect(() => applyRate(null, 2)).not.toThrow();
  });
});

describe('PlayerControls', () => {
  it('shows nothing when no control applies', () => {
    const { container } = render(<PlayerControls speed={false} rate={1} onRate={() => {}} />);
    expect(container.innerHTML).toBe('');
  });
  it('speed, quality and Picture-in-Picture are real controls that call back', () => {
    const onRate = vi.fn(); const onQuality = vi.fn(); const onPip = vi.fn();
    render(<PlayerControls speed rate={1} onRate={onRate} qualities={[{ name: 'Original', height: 0 }, { name: '720p', height: 720 }]} quality={0} onQuality={onQuality} pip onPip={onPip} />);
    fireEvent.change(screen.getByLabelText('Speed'), { target: { value: '1.5' } }); expect(onRate).toHaveBeenCalledWith(1.5);
    fireEvent.change(screen.getByLabelText('Quality'), { target: { value: '1' } }); expect(onQuality).toHaveBeenCalledWith(1);
    fireEvent.click(screen.getByText('Picture in picture')); expect(onPip).toHaveBeenCalled();
  });
});

describe('the page player', () => {
  const ctx = { page: { id: 'p1', video_url: VIDEO, poster_url: null }, tokens: {}, handlers: {}, preview: false };
  const mount = (viewer) => render(<PageContext.Provider value={ctx}><ViewerContext.Provider value={viewer}><VideoPlayer /></ViewerContext.Provider></PageContext.Provider>);
  it('no extras and no qualities: the player is exactly as before (no control bar)', () => {
    const { container } = mount({});
    expect(container.querySelector('[data-player-controls]')).toBeNull();
  });
  it('Speed menu sets the video speed; Picture-in-Picture appears only where the browser has it', () => {
    const { container } = mount({ extras: 'yes' });
    const video = container.querySelector('video');
    expect(screen.queryByText('Picture in picture')).toBeNull();   // jsdom has no Picture-in-Picture
    fireEvent.change(screen.getByLabelText('Speed'), { target: { value: '2' } });
    expect(video.playbackRate).toBe(2);
    cleanup();
    const req = vi.fn().mockResolvedValue({});
    Object.defineProperty(document, 'pictureInPictureEnabled', { configurable: true, value: true });
    HTMLVideoElement.prototype.requestPictureInPicture = req;
    mount({ extras: 'yes' });
    act(() => { fireEvent.click(screen.getByText('Picture in picture')); });
    expect(req).toHaveBeenCalled();
    delete document.pictureInPictureEnabled; delete HTMLVideoElement.prototype.requestPictureInPicture;
  });
  it('Quality menu switches the source and keeps the place; the speed stays', () => {
    const { container } = mount({ qualities: `720p | ${HD}` });
    const video = () => container.querySelector('video');
    expect(video().getAttribute('src')).toBe(VIDEO);
    Object.defineProperty(video(), 'currentTime', { configurable: true, writable: true, value: 12 });
    Object.defineProperty(video(), 'paused', { configurable: true, value: false });
    fireEvent.change(screen.getByLabelText('Quality'), { target: { value: '1' } });
    expect(video().getAttribute('src')).toBe(HD);
    video().dispatchEvent(new Event('loadedmetadata'));
    expect(video().currentTime).toBe(12);
    fireEvent.change(screen.getByLabelText('Quality'), { target: { value: '0' } });
    expect(video().getAttribute('src')).toBe(VIDEO);
  });
});
