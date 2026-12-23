import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../../../../lib/microdrama/api.js', () => ({ call: vi.fn(), loadJobs: () => [], saveJobs: vi.fn() }));
vi.mock('../../../../lib/loading.js', () => ({ showToast: vi.fn() }));

import { MicroDramaStudio } from '../MicroDramaStudio.js';
import { call } from '../../../../lib/microdrama/api.js';
import { showToast } from '../../../../lib/loading.js';
import { findHelp } from '../../../studio/tooltipLayer.js';

const $ = (sel) => document.querySelector(sel);
const button = (label) => [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === label);
const pick = (btn, label) => {
  $(btn).click();
  [...document.querySelectorAll('button[aria-pressed]')].find((r) => r.querySelector('span').textContent === label).click();
};
const type = (text) => { const t = $('#md-prompt-textarea'); t.value = text; t.dispatchEvent(new Event('input')); };

describe('MicroDrama Studio', () => {
  let studio;
  beforeEach(() => { vi.clearAllMocks(); vi.useFakeTimers(); document.body.innerHTML = ''; studio = MicroDramaStudio(); document.body.appendChild(studio); });
  afterEach(() => { studio.cleanup(); vi.useRealTimers(); });

  it('gives every control its own hover help', () => {
    const controls = [...studio.querySelectorAll('textarea, input, #md-mode-btn, #md-style-btn, #md-ratio-btn, #md-ideas-btn, #md-advanced-btn, #md-length-btn, #md-model-btn'), button('Generate')];
    expect(controls).toHaveLength(11);
    for (const c of controls) expect(findHelp(c)?.entry.summary, c.id || c.textContent).toBeTruthy();
  });

  it('cannot generate without a story', () => {
    expect(button('Generate').disabled).toBe(true);
    type('a story');
    expect(button('Generate').disabled).toBe(false);
  });

  it('sends the chosen controls, then shows progress and the finished video', async () => {
    call.mockResolvedValueOnce({ job_id: 'a'.repeat(32) })
      .mockResolvedValueOnce({ status: 'running', progress: 55, message: 'Frames', log: ['Developing story...'] })
      .mockResolvedValue({ status: 'completed', progress: 100, video_url: 'https://x/v.mp4' });
    pick('#md-mode-btn', 'Script to Video');
    pick('#md-ratio-btn', '9:16');
    $('#md-advanced-btn').click();
    pick('#md-length-btn', '10s clips');
    pick('#md-model-btn', 'Kling 2.1 Master');
    type('INT. BAKERY');
    button('Generate').click();
    await vi.advanceTimersByTimeAsync(0);
    expect(call.mock.calls[0][0].body).toMatchObject({ mode: 'script2video', script: 'INT. BAKERY', aspect_ratio: '9:16', clip_seconds: 10, video_model: 'kling' });
    expect(studio.textContent).toContain('Developing story...');
    expect(studio.querySelector('li[data-state="active"]').textContent).toBe('Frames');
    await vi.advanceTimersByTimeAsync(3000);
    expect(studio.querySelector('video').src).toBe('https://x/v.mp4');
    expect(button('Generate').disabled).toBe(false);
  });

  it('shows the server error when a job cannot start', async () => {
    call.mockRejectedValueOnce(new Error('MicroDrama Studio is not set up on this site yet'));
    type('a story');
    button('Generate').click();
    await vi.advanceTimersByTimeAsync(0);
    expect(showToast.mock.calls[0][0]).toContain('not set up');
    expect(button('Generate').disabled).toBe(false);
  });
});
