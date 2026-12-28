// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act, waitFor, cleanup } from '@testing-library/react';
import { PageContext } from '../editor/context.js';
import { FakeTrack, FakeStream, FakeRecorder } from '../../recorder/__tests__/fakes.js';

const submit = vi.fn();
vi.mock('../videoResponse.js', async (orig) => ({ ...(await orig()), submitVideoResponse: (...a) => submit(...a) }));
const { VideoResponseRequest, videoResponseConfig } = await import('../editor/videoResponse.jsx');
const { editorConfig } = await import('../editor/config.jsx');

const ui = (props = {}, ctx = {}) => render(
  <PageContext.Provider value={{ page: { id: 'page00001' }, tokens: {}, handlers: {}, preview: false, ...ctx }}>
    <VideoResponseRequest {...videoResponseConfig.defaultProps} {...props} />
  </PageContext.Provider>,
);

let getUserMedia;
beforeEach(() => {
  FakeRecorder.all = []; FakeTrack.all = []; submit.mockReset();
  getUserMedia = vi.fn(async () => new FakeStream([new FakeTrack('video'), new FakeTrack('audio')]));
  Object.defineProperty(globalThis.navigator, 'mediaDevices', { value: { getUserMedia }, configurable: true });
  globalThis.MediaRecorder = FakeRecorder;
  URL.createObjectURL = vi.fn(() => 'blob:fake'); URL.revokeObjectURL = vi.fn();
  vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
});
afterEach(() => { cleanup(); vi.useRealTimers(); delete globalThis.MediaRecorder; });

const adv = (ms) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

describe('editor registration', () => {
  it('is a separate component in its own category with prompt, max seconds and consent text', () => {
    expect(editorConfig.components.VideoResponse.label).toBe('Video response request');
    expect(Object.keys(editorConfig.components.VideoResponse.fields)).toEqual(expect.arrayContaining(['prompt', 'maxSeconds', 'consentText']));
    expect(editorConfig.categories.replies.components).toEqual(['VideoResponse']);
  });
});

describe('public recorder', () => {
  it('asks for nothing until the visitor presses the button, then records, previews, needs consent and sends', async () => {
    ui({ maxSeconds: 60 });
    expect(getUserMedia).not.toHaveBeenCalled();
    expect(FakeRecorder.all).toHaveLength(0);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Record a video reply' })); });
    expect(getUserMedia).toHaveBeenCalledTimes(1);
    expect(FakeRecorder.all).toHaveLength(0); // camera preview only: still nothing recorded
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Start recording' })); });
    await waitFor(() => expect(FakeRecorder.all).toHaveLength(1));
    expect(FakeRecorder.all[0].options.videoBitsPerSecond).toBe(2_500_000);
    await adv(3000);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Stop' })); });
    await adv(10);
    expect(await screen.findByLabelText('Preview of your reply')).toBeTruthy();
    expect(FakeTrack.all.every((t) => t.stopped)).toBe(true); // camera released after the take
    const send = screen.getByRole('button', { name: 'Send my reply' });
    expect(send.disabled).toBe(true); // consent not ticked
    fireEvent.click(screen.getByRole('checkbox'));
    expect(send.disabled).toBe(false);
    submit.mockResolvedValue({ ok: true });
    await act(async () => { fireEvent.click(send); });
    expect(submit).toHaveBeenCalledTimes(1);
    const arg = submit.mock.calls[0][0];
    expect(arg).toMatchObject({ pageId: 'page00001', consent: true, maxSeconds: 60 });
    expect(arg.durationS).toBeGreaterThanOrEqual(2.9); expect(arg.durationS).toBeLessThanOrEqual(3.6);
    expect(arg.blob.type).toBe('video/mp4'); expect(arg.blob.size).toBeGreaterThan(0);
    expect(arg.consentText).toMatch(/may watch and keep/);
    expect(await screen.findByText(/Your video reply was sent/)).toBeTruthy();
  });

  it('stops by itself at the page limit', async () => {
    ui({ maxSeconds: 30 });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Record a video reply' })); });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Start recording' })); });
    await waitFor(() => expect(FakeRecorder.all).toHaveLength(1));
    await adv(30_500);
    expect(await screen.findByLabelText('Preview of your reply')).toBeTruthy();
    expect(FakeRecorder.all[0].state).toBe('inactive');
  });

  it('lets the visitor record again and discards the first take', async () => {
    ui();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Record a video reply' })); });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Start recording' })); });
    await adv(2000);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Stop' })); });
    await adv(10);
    await act(async () => { fireEvent.click(await screen.findByRole('button', { name: 'Record again' })); });
    expect(getUserMedia).toHaveBeenCalledTimes(2);
    expect(screen.queryByLabelText('Preview of your reply')).toBeNull();
    expect(screen.getByRole('button', { name: 'Start recording' })).toBeTruthy();
    expect(submit).not.toHaveBeenCalled();
  });

  it('explains a denied camera and offers the file picker', async () => {
    getUserMedia.mockRejectedValueOnce(Object.assign(new Error('x'), { name: 'NotAllowedError' }));
    ui();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Record a video reply' })); });
    expect((await screen.findByRole('alert')).textContent).toMatch(/permission was blocked/);
    expect(screen.queryByRole('button', { name: 'Record a video reply' })).toBeNull();
    expect(screen.getByLabelText('Choose a video file to send')).toBeTruthy();
    expect(FakeRecorder.all).toHaveLength(0);
  });

  it('explains an unsupported browser without ever asking for the camera', async () => {
    delete globalThis.MediaRecorder;
    ui();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Record a video reply' })); });
    expect((await screen.findByRole('alert')).textContent).toMatch(/cannot record video/);
    expect(getUserMedia).not.toHaveBeenCalled();
  });

  it('shows the server error and keeps the take so the visitor can retry', async () => {
    ui();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Record a video reply' })); });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Start recording' })); });
    await adv(2000);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Stop' })); });
    await adv(10);
    fireEvent.click(await screen.findByRole('checkbox'));
    submit.mockResolvedValue({ ok: false, error: 'Too many videos sent. Please try again later.' });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Send my reply' })); });
    expect((await screen.findByRole('alert')).textContent).toMatch(/Too many videos/);
    expect(screen.getByLabelText('Preview of your reply')).toBeTruthy();
  });

  it('refuses a chosen file of the wrong type before any upload', async () => {
    ui();
    const input = screen.getByLabelText('Choose a video file to send');
    await act(async () => { fireEvent.change(input, { target: { files: [new File(['x'], 'a.png', { type: 'image/png' })] } }); });
    await adv(10);
    expect((await screen.findByRole('alert')).textContent).toMatch(/Only WebM or MP4/);
    expect(submit).not.toHaveBeenCalled();
  });

  it('says so when a video file length cannot be read (jsdom never loads media)', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
    ui();
    const input = screen.getByLabelText('Choose a video file to send');
    await act(async () => { fireEvent.change(input, { target: { files: [new File(['x'], 'a.webm', { type: 'video/webm' })] } }); });
    await adv(8100);
    expect(screen.getByRole('alert').textContent).toMatch(/could not read the length/);
    expect(submit).not.toHaveBeenCalled();
  });

  it('in the editor preview it never touches the camera', () => {
    ui({}, { preview: true });
    expect(screen.getByRole('button', { name: 'Record a video reply' }).disabled).toBe(true);
    expect(getUserMedia).not.toHaveBeenCalled();
  });
});
