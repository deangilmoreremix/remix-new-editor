import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';

const navigate = vi.fn();
vi.mock('../../../lib/router.js', () => ({ navigate: (...a) => navigate(...a) }));

import { StepList, clearStepProgress } from '../StudioSteps.jsx';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const steps = [
  { n: 1, title: 'Pick Video mode', body: 'Switch to Video mode when you already have footage.', example: 'dubbing.mp4', expect: 'The model list changes to Video models.', media: { type: 'clip', src: 'https://example.test/tour.mp4', captions: 'https://example.test/c.vtt', poster: 'https://example.test/p.webp', start: 33, end: 48, label: 'Video mode' } },
  { n: 2, title: 'Upload your audio', body: 'Upload the audio you want the mouth to match.', expect: 'The audio label shows a check mark and the file name.', media: { type: 'image', src: '/guides/x/audio.webp', label: 'Audio' } },
  { n: 3, title: 'Generate and download', body: 'Click Generate and download the result when it appears.', expect: 'A video plays in the result canvas.', studio: 'lipsync', studioName: 'Lip Sync Studio' },
];

describe('StepList', () => {
  let host;
  let root;
  const mount = async (props = {}) => {
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
    await act(async () => { root.render(<StepList lessonId="t::lesson" steps={steps} openRoute="lipsync" status="in-progress" onToggleCompleted={() => {}} {...props} />); });
  };
  const nested = () => [...host.querySelectorAll('button')].filter((b) => b.querySelector('button, a[href], input, select, textarea'));

  beforeEach(() => { localStorage.clear(); navigate.mockClear(); });
  afterEach(async () => { await act(async () => root.unmount()); host.remove(); });

  it('renders every step with its example, what you should see, and no nested buttons', async () => {
    await mount();
    expect(host.textContent).toContain('Pick Video mode');
    expect(host.textContent).toContain('dubbing.mp4');
    expect(host.textContent).toContain('You should see:');
    expect(host.textContent).toContain('0 of 3 done');
    expect(nested()).toHaveLength(0);
  });

  it('loads no video until a step clip is played, then plays only its slice of the tour', async () => {
    await mount();
    expect(host.querySelector('video')).toBeNull();
    const play = host.querySelector('button[aria-label^="Play this step"]');
    expect(play).toBeTruthy();
    await act(async () => { play.click(); });
    expect(host.querySelector('video').getAttribute('src')).toBe('https://example.test/tour.mp4#t=33,48');
    expect(host.querySelector('video track')).toBeNull(); // captions are burned into the tour
  });

  it('ticks steps, remembers them, and offers to complete the lesson once all are done', async () => {
    const complete = vi.fn();
    await mount({ onToggleCompleted: complete });
    expect(host.textContent).not.toContain('Mark lesson complete');
    for (const n of [1, 2, 3]) await act(async () => { host.querySelector(`button[aria-label="Step ${n} done"]`).click(); });
    expect(host.textContent).toContain('3 of 3 done');
    expect(JSON.parse(localStorage.getItem('academy_steps'))['t::lesson']).toEqual([1, 2, 3]);
    const done = [...host.querySelectorAll('button')].find((b) => /Mark lesson complete/.test(b.textContent));
    await act(async () => { done.click(); });
    expect(complete).toHaveBeenCalledTimes(1);
    await act(async () => root.unmount());
    await mount();
    expect(host.textContent).toContain('3 of 3 done');
  });

  it('opens the lesson studio from step 1 and a step\'s own studio from workflow steps', async () => {
    await mount();
    const open = [...host.querySelectorAll('button')].filter((b) => /^Open /.test(b.textContent.trim()));
    expect(open.map((b) => b.textContent.trim())).toEqual(['Open the studio', 'Open Lip Sync Studio']);
    await act(async () => { open[0].click(); });
    expect(navigate).toHaveBeenCalledWith('lipsync');
  });

  it('still works when browser storage is blocked', async () => {
    const spy = vi.spyOn(window.Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked'); });
    await mount();
    expect(host.textContent).toContain('0 of 3 done');
    spy.mockRestore();
  });

  it('forgets ticked steps when the hub resets progress', async () => {
    await mount();
    await act(async () => { host.querySelector('button[aria-label="Step 1 done"]').click(); });
    expect(JSON.parse(localStorage.getItem('academy_steps'))['t::lesson']).toEqual([1]);
    clearStepProgress();
    expect(localStorage.getItem('academy_steps')).toBeNull();
    await act(async () => root.unmount());
    await mount();
    expect(host.textContent).toContain('0 of 3 done');
  });

  it('shows a finished example for a result step as a poster until it is played, labeled as an example', async () => {
    const withExample = [{ n: 1, title: 'Generate and check', body: 'Click Generate and check the result in the canvas.', expect: 'A video plays in the canvas.', media: { type: 'example', kind: 'clip', poster: 'https://example.test/p.webp', src: 'https://example.test/finished.webm', label: 'Finished clip' } }];
    await mount({ steps: withExample });
    expect(host.querySelector('video')).toBeNull();
    expect(host.textContent).toContain('Example of a finished result');
    await act(async () => { host.querySelector('button[aria-label^="Play an example result"]').click(); });
    expect(host.querySelector('video').getAttribute('src')).toBe('https://example.test/finished.webm');
  });
});
