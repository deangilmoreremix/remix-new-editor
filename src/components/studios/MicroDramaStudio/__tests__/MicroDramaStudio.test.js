import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from 'vitest';
import { fireEvent, waitFor, screen } from '@testing-library/react';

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
// Loads React and antd once; jsdom has no ResizeObserver, which antd needs.
beforeAll(async () => {
  globalThis.ResizeObserver ||= class { observe() {} unobserve() {} disconnect() {} };
  await import('../aidViews/views.jsx');
}, 60000);
const loaded = () => waitFor(() => expect($('.create-workflow')).toBeTruthy());
const step = (name) => fireEvent.click($(`.create-workflow button[aria-label^="${name},"]`));
const press = (name) => fireEvent.click(screen.getByRole('button', { name, hidden: true }));
const type = (text) => { const t = $('#md-prompt-textarea'); t.value = text; t.dispatchEvent(new Event('input')); };

describe('SmartDrama', () => {
  let studio;
  beforeEach(() => { vi.clearAllMocks(); vi.useFakeTimers(); document.body.innerHTML = ''; studio = MicroDramaStudio(); document.body.appendChild(studio); });
  afterEach(() => { studio.cleanup(); vi.useRealTimers(); });

  it('gives every control its own hover help', () => {
    const controls = [...studio.querySelectorAll('textarea, input, #md-mode-btn, #md-style-btn, #md-ratio-btn, #md-ideas-btn, #md-advanced-btn, #md-length-btn, #md-model-btn'), button('Make my drama')];
    expect(controls).toHaveLength(11);
    expect(findHelp(button('Step by step'))?.entry.summary).toBeTruthy();
    for (const c of controls) expect(findHelp(c)?.entry.summary, c.id || c.textContent).toBeTruthy();
  });

  it('offers step by step only when the gateway serves projects', async () => {
    await vi.advanceTimersByTimeAsync(0);
    expect(button('Step by step').classList.contains('hidden')).toBe(false);
    studio.cleanup();
    document.body.innerHTML = '';
    projects.list.mockRejectedValueOnce(Object.assign(new Error('Not Found'), { status: 404 }));
    studio = MicroDramaStudio();
    document.body.appendChild(studio);
    await vi.advanceTimersByTimeAsync(0);
    expect(button('Step by step').classList.contains('hidden')).toBe(true);
    expect(button('Make my drama')).toBeTruthy();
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
    call.mockRejectedValueOnce(new Error('SmartDrama is not set up on this site yet'));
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
      expect(studio.textContent).toContain('This replaces your scenes.');
      expect(projects.action).not.toHaveBeenCalled();
      button('Confirm write script again').click();
      await tick();
      expect(studio.textContent).toContain('Writing');
      expect(button('Confirm write script again') || button('Write script again')).toHaveProperty('disabled', true);
    });

    it('warns that writing again also clears the shots', async () => {
      projects.create.mockResolvedValue(project({ shots: [{ id: 'a', scene_id: 's1', asset_ids: [] }] }));
      projects.estimate.mockResolvedValue({ total: 0.5, items: 1, unpriced: 0 });
      type('a story');
      button('Step by step').click();
      await tick();
      button('Write script again').click();
      expect(studio.textContent).toContain('This replaces your scenes and clears all shots, with their frames, clips and voices.');
      expect(projects.action).not.toHaveBeenCalled();
    });

    it('will not export with missing clips unless asked, and gives every control hover help', async () => {
      await start();
      projects.get.mockResolvedValue(project());
      vi.useRealTimers();
      await loaded();
      for (const name of ['Script', 'Assets', 'Storyboard', 'Video', 'Voice', 'Export']) {
        step(name);
        // The step strip has aid-studio's own antd tooltips.
        for (const c of studio.querySelectorAll('input, textarea, select, button')) {
          if (!c.closest('.hidden, .create-workflow')) expect(findHelp(c)?.entry.summary, `${name}: ${c.outerHTML}`).toBeTruthy();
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

describe('SmartDrama aid-studio views', () => {
  const id = 'd'.repeat(32);
  const shot = (sid, extra) => ({ id: sid, scene_id: 's1', visual: `view ${sid} <b>`, motion: '', audio: '', speaker: '', dialogue: '', asset_ids: ['a1'], ...extra });
  const base = {
    id, settings: { mode: 'idea2video', idea: 'a story', style: 'Cinematic', aspect_ratio: '16:9', clip_seconds: 5, video_model: 'seedance' },
    story: '', scenes: [{ id: 's1', title: 'One', script: 'x' }], assets: [{ id: 'a1', kind: 'character', name: 'Mo', description: 'd', outfit: '', voice_id: '', image_url: null, status: 'failed', error: 'model said no' }],
    shots: [shot('a', { frame_url: 'https://x/media/a.png' }), shot('b')], export: {}, task: { running: false },
  };
  const copy = (v) => JSON.parse(JSON.stringify(v));
  let studio;
  let server;
  const open = async (name) => {
    step(name);
    await waitFor(() => expect($('[aria-current="step"]').textContent).toBe(name));
  };
  beforeEach(async () => {
    vi.clearAllMocks(); document.body.innerHTML = '';
    server = copy(base);
    studio = MicroDramaStudio(); document.body.appendChild(studio);
    projects.create.mockImplementation(async () => copy(server));
    projects.patch.mockImplementation(async (_, changes) => { server = { ...server, ...copy(changes) }; return copy(server); });
    projects.action.mockImplementation(async (_, { action }) => copy({ ...server, task: { running: true, action, message: 'Drawing', done: 0, total: 1 } }));
    projects.get.mockImplementation(async () => copy(server));
    projects.estimate.mockResolvedValue({ total: 0.25, items: 1, unpriced: 0 });
    type('a story');
    button('Step by step').click();
    await loaded();
  });
  afterEach(() => studio.cleanup());

  it("shows aid-studio's storyboard list and cards, escaping shot text, and Next step", async () => {
    await open('Storyboard');
    screen.getByText('Storyboard progress: 1/2');
    expect($('button[aria-label="Script, Done"]')).toBeTruthy();
    expect(screen.getAllByLabelText('Drag to reorder')).toHaveLength(2);
    expect(screen.getAllByText('Visual: view a <b>')).toHaveLength(1);
    fireEvent.click(screen.getByText('Cards'));
    expect(screen.queryByLabelText('Drag to reorder')).toBeNull();
    button('Next step').click();
    await screen.findByText('Video progress: 0/2');
    await open('Voice');
    await screen.findByText('Voice progress: 0/0');
    expect(projects.action).not.toHaveBeenCalled();
  });

  it('saves an edit before asking the cost, and runs only after Confirm', async () => {
    await open('Assets');
    screen.getByText('Failed: model said no');
    fireEvent.click(screen.getByText('Mo'));
    const name = screen.getByDisplayValue('Mo');
    fireEvent.change(name, { target: { value: 'Moe' } });
    fireEvent.blur(name);
    press('Regenerate');
    await screen.findByText('About $0.25 for 1 item');
    expect(projects.action).not.toHaveBeenCalled();
    expect(projects.patch.mock.invocationCallOrder[0]).toBeLessThan(projects.estimate.mock.invocationCallOrder.at(-1));
    expect(projects.estimate.mock.calls.at(-1)[1]).toEqual({ action: 'images', ids: ['a1'] });
    expect(projects.patch.mock.calls[0][1].assets[0]).toMatchObject({ id: 'a1', name: 'Moe' });
    press('Confirm');
    await waitFor(() => expect(projects.action).toHaveBeenCalledWith(id, { action: 'images', ids: ['a1'] }));
  });

  it('copies a shot, then makes frames only after Confirm', async () => {
    await open('Storyboard');
    fireEvent.click(screen.getAllByRole('button', { name: 'Copy shot', hidden: true })[0]);
    await waitFor(() => expect(projects.patch).toHaveBeenCalled());
    expect(projects.patch.mock.calls[0][1].shots).toHaveLength(3);
    expect(projects.patch.mock.calls[0][1].shots[1]).toEqual({ id: '', scene_id: 's1', visual: 'view a <b>', motion: '', audio: '', speaker: '', dialogue: '', asset_ids: ['a1'] });
    press('Make all missing frames');
    await screen.findByText('About $0.25 for 1 item');
    expect(projects.action).not.toHaveBeenCalled();
    press('Confirm');
    await waitFor(() => expect(projects.action).toHaveBeenCalledWith(id, { action: 'frames', ids: undefined }));
  });

  it('removes its React roots on cleanup', async () => {
    await open('Storyboard');
    studio.cleanup();
    expect(studio.querySelector('.aid-studio')).toBeNull();
  });
});
