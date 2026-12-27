import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const store = vi.hoisted(() => ({ jobs: [] }));
vi.mock('../../../../lib/microdrama/api.js', () => ({ call: vi.fn(), loadJobs: () => store.jobs, saveJobs: vi.fn(),
  projects: { list: vi.fn(async () => ({ projects: [] })), get: vi.fn(), create: vi.fn(), patch: vi.fn(), action: vi.fn(), estimate: vi.fn() },
}));
vi.mock('../../../../lib/loading.js', () => ({ showToast: vi.fn() }));

import { MicroDramaStudio } from '../MicroDramaStudio.js';
import { call, projects } from '../../../../lib/microdrama/api.js';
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
    const controls = [...studio.querySelectorAll('textarea, input, #md-mode-btn, #md-style-btn, #md-ratio-btn, #md-ideas-btn, #md-advanced-btn, #md-length-btn, #md-model-btn'), button('Make my drama')];
    expect(controls).toHaveLength(11);
    expect(findHelp(button('Step by step'))?.entry.summary).toBeTruthy();
    for (const c of controls) expect(findHelp(c)?.entry.summary, c.id || c.textContent).toBeTruthy();
  });

  it('cannot generate without a story', () => {
    expect(button('Make my drama').disabled).toBe(true);
    type('a story');
    expect(button('Make my drama').disabled).toBe(false);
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
    button('Make my drama').click();
    await vi.advanceTimersByTimeAsync(0);
    expect(call.mock.calls[0][0].body).toMatchObject({ mode: 'script2video', script: 'INT. BAKERY', aspect_ratio: '9:16', clip_seconds: 10, video_model: 'kling' });
    expect(studio.textContent).toContain('Developing story...');
    expect(studio.querySelector('li[data-state="active"]').textContent).toBe('Frames');
    await vi.advanceTimersByTimeAsync(3000);
    expect(studio.querySelector('video').src).toBe('https://x/v.mp4');
    expect(button('Make my drama').disabled).toBe(false);
  });

  it('shows the server error when a job cannot start', async () => {
    call.mockRejectedValueOnce(new Error('MicroDrama Studio is not set up on this site yet'));
    type('a story');
    button('Make my drama').click();
    await vi.advanceTimersByTimeAsync(0);
    expect(showToast.mock.calls[0][0]).toContain('not set up');
    expect(button('Make my drama').disabled).toBe(false);
  });

  describe('step by step', () => {
    const id = 'c'.repeat(32);
    const project = (extra = {}) => ({
      id, settings: { mode: 'idea2video', idea: 'a story', style: 'Cinematic', aspect_ratio: '16:9', clip_seconds: 5, video_model: 'seedance' },
      story: '', scenes: [{ id: 's1', title: 'One', script: 'x' }], assets: [], shots: [], export: {}, task: { running: false }, ...extra,
    });
    const tick = () => vi.advanceTimersByTimeAsync(0);
    const start = async () => {
      projects.create.mockResolvedValue(project());
      projects.estimate.mockResolvedValue({ total: 0.5, items: 1, unpriced: 0 });
      type('a story');
      button('Step by step').click();
      await tick();
    };

    it('runs nothing paid without a click, and shows the estimate first', async () => {
      await start();
      expect(studio.textContent).toContain('Estimated cost $0.50 for 1 item');
      expect(projects.action).not.toHaveBeenCalled();
      const redo = button('Rewrite with AI');
      studio.querySelector('input[aria-label="Rewrite instruction"]').value = 'tenser';
      redo.click();
      await tick();
      expect(projects.action).not.toHaveBeenCalled();
      projects.action.mockResolvedValue(project({ task: { running: true, message: 'Rewriting', done: 0, total: 1 } }));
      projects.get.mockResolvedValue(project({ scenes: [{ id: 's1', title: 'One', script: 'tense' }] }));
      redo.click();
      await tick();
      expect(projects.action).toHaveBeenCalledWith(id, { action: 'rewrite', ids: ['s1'], instruction: 'tenser' });
      expect(studio.textContent).toContain('Rewriting');
      await vi.advanceTimersByTimeAsync(3000);
      expect(studio.querySelector('textarea[aria-label="Scene script"]').value).toBe('tense');
    });

    it('blocks paid buttons until edits are saved', async () => {
      await start();
      const script = studio.querySelector('textarea[aria-label="Scene script"]');
      script.value = 'new';
      script.dispatchEvent(new Event('input'));
      expect(button('Write script again').disabled).toBe(true);
      projects.patch.mockResolvedValue(project({ scenes: [{ id: 's1', title: 'One', script: 'new' }] }));
      button('Save changes').click();
      await tick();
      expect(projects.patch).toHaveBeenCalledWith(id, { scenes: [{ id: 's1', title: 'One', script: 'new' }] });
      expect(button('Write script again').disabled).toBe(false);
    });

    it('treats unsaved settings as edits and reloads after a failed action', async () => {
      await start();
      type('another story');
      button('Script').click();
      expect(button('Write script again').disabled).toBe(true);
      button('Discard').click();
      await tick();
      projects.action.mockRejectedValue(new Error('timed out'));
      projects.get.mockResolvedValue(project({ task: { running: true, message: 'Writing' } }));
      button('Write script again').click();
      await tick();
      expect(studio.textContent).toContain('Writing');
      expect(button('Write script again').disabled).toBe(true);
    });

    it('will not export with missing clips unless asked, and gives every control hover help', async () => {
      await start();
      projects.get.mockResolvedValue(project());
      for (const name of ['Script', 'Assets', 'Storyboard', 'Video', 'Voice', 'Export']) {
        button(name).click();
        for (const c of studio.querySelectorAll('nav button, input, textarea, select, button')) {
          if (!c.closest('.hidden')) expect(findHelp(c)?.entry.summary, `${name}: ${c.textContent}`).toBeTruthy();
        }
      }
      expect(button('Export video').disabled).toBe(true);
    });
  });

  describe('saved dramas', () => {
    const id = 'b'.repeat(32);
    const open = async () => {
      studio.cleanup();
      document.body.innerHTML = '';
      store.jobs = [{ id, prompt: 'old drama', status: 'completed', progress: 100, video_url: 'https://x/expired.mp4' }];
      studio = MicroDramaStudio();
      document.body.appendChild(studio);
      await vi.advanceTimersByTimeAsync(0);
    };
    const download = () => [...studio.querySelectorAll('a')].filter((a) => a.textContent === 'Download' || a.textContent === 'Open');
    afterEach(() => { store.jobs = []; });

    it('refreshes the expired link', async () => {
      call.mockResolvedValue({ status: 'completed', progress: 100, video_url: 'https://x/fresh.mp4' });
      await open();
      expect(call).toHaveBeenCalledWith({ job: id });
      expect(studio.querySelector('video').src).toBe('https://x/fresh.mp4');
    });

    it('says so when the video is gone from the server', async () => {
      call.mockRejectedValue(Object.assign(new Error('Job not found'), { status: 404 }));
      await open();
      expect(studio.textContent).toContain('This video is no longer on the server');
      expect(studio.querySelector('video')).toBeNull();
      expect(download()).toHaveLength(0);
    });

    it('replaces a player that cannot load with a plain message, once', async () => {
      call.mockRejectedValue(new Error('down'));
      await open();
      studio.querySelector('video').dispatchEvent(new Event('error'));
      expect(studio.textContent).toContain('This video could not be loaded. Reload the page to try again.');
      expect(studio.querySelector('video')).toBeNull();
      expect(download()).toHaveLength(0);
      await vi.advanceTimersByTimeAsync(10000);
      expect(studio.querySelector('video')).toBeNull();
      expect(call).toHaveBeenCalledTimes(1);
    });
  });
});

describe('MicroDrama Studio storyboard view', () => {
  const id = 'd'.repeat(32);
  const shot = (sid, extra) => ({ id: sid, scene_id: 's1', visual: `visual ${sid}`, motion: '', audio: '', speaker: '', dialogue: '', asset_ids: [], ...extra });
  const project = {
    id, settings: { mode: 'idea2video', idea: 'a story', style: 'Cinematic', aspect_ratio: '16:9', clip_seconds: 5, video_model: 'seedance' },
    story: '', scenes: [{ id: 's1', title: 'One', script: 'x' }], assets: [], shots: [shot('a', { frame_url: 'https://x/media/a.png' }), shot('b')], export: {}, task: { running: false },
  };
  let studio;
  const tick = () => vi.advanceTimersByTimeAsync(0);
  beforeEach(async () => {
    vi.clearAllMocks(); vi.useFakeTimers(); document.body.innerHTML = '';
    studio = MicroDramaStudio(); document.body.appendChild(studio);
    projects.create.mockResolvedValue(JSON.parse(JSON.stringify(project)));
    projects.estimate.mockResolvedValue({ total: 0.2, items: 1, unpriced: 0 });
    type('a story');
    button('Step by step').click();
    await tick();
    button('Next step').click(); // Script -> Assets
    button('Next step').click(); // Assets -> Storyboard
    await tick();
  });
  afterEach(() => { studio.cleanup(); vi.useRealTimers(); });

  it('ticks finished steps, counts frames and switches between list and cards', async () => {
    expect($('[aria-current="step"]').textContent).toBe('Storyboard');
    expect(button('Script').dataset.done).toBe('true');
    expect(button('Storyboard').dataset.done).toBeUndefined();
    expect(studio.textContent).toContain('Storyboard progress: 1/2');
    expect(studio.querySelectorAll('.storyboard-list-item')).toHaveLength(2);
    button('▦ Cards').click();
    await tick();
    expect(studio.querySelectorAll('.storyboard-card')).toHaveLength(2);
    for (const c of studio.querySelectorAll('nav button, .md-aid button, .md-aid a, .md-aid summary')) expect(findHelp(c)?.entry.summary, c.textContent).toBeTruthy();
  });

  it('shows the estimate before making a frame and runs it only on Confirm', async () => {
    button('Make frame').click();
    await tick();
    expect(projects.action).not.toHaveBeenCalled();
    projects.action.mockResolvedValue(JSON.parse(JSON.stringify(project)));
    button('Confirm make frame ($0.20)').click();
    await tick();
    expect(projects.action).toHaveBeenCalledWith(id, { action: 'frames', ids: ['b'] });
  });

  it('edits, copies and deletes shots, then saves them', async () => {
    button('Edit script').click();
    await tick();
    expect($('textarea[aria-label="Visual"]').value).toBe('visual a');
    button('Copy shot').click();
    expect(studio.querySelectorAll('.storyboard-list-item')).toHaveLength(3);
    expect(button('Make missing frames').disabled).toBe(true);
    button('Delete shot').click();
    projects.patch.mockResolvedValue(JSON.parse(JSON.stringify(project)));
    button('Save changes').click();
    await tick();
    const saved = projects.patch.mock.calls[0][1].shots;
    expect(saved.map((s) => s.visual)).toEqual(['visual a', 'visual b']);
    expect(saved[0].id).not.toBe('a');
    expect(saved[0].frame_url).toBeUndefined();
  });
});
