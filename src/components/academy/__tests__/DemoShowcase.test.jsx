import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';

const navigate = vi.fn();
const openStyleInStudio = vi.fn();
vi.mock('../../../lib/router.js', () => ({ navigate: (...a) => navigate(...a) }));
vi.mock('../../../lib/examplesRail.js', () => ({ openStyleInStudio: (...a) => openStyleInStudio(...a) }));

import { StudioSeeTab } from '../InteractiveTemplates.jsx';
import { getLessonById } from '../../../data/academy/catalog.js';
import demos from '../../../data/academy/studioDemos.generated.json';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 30)); });

const LESSON_ID = '18-video-studios::02-cinema-studio';

describe('See tab: Made with this studio', () => {
  let host;
  let root;
  const mount = async (lessonId = LESSON_ID) => {
    const lesson = getLessonById(lessonId);
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
    await act(async () => { root.render(<StudioSeeTab assetIds={lesson.relatedAssetIds} lessonId={lesson.id} trackSlug={lesson.trackSlug} studioRoute={lesson.openRoute} />); });
    await flush();
  };
  beforeEach(() => { navigate.mockClear(); openStyleInStudio.mockClear(); });
  afterEach(async () => { await act(async () => root.unmount()); host.remove(); });

  it('shows 6 poster cards first, with no video element, and reveals the rest on request', async () => {
    await mount();
    expect(host.textContent).toContain('Made with this studio');
    const cards = () => [...host.querySelectorAll('button')].filter((b) => b.querySelector('img') && /^$|./.test(b.textContent) && b.closest('.grid') && b.querySelector('p'));
    const demoGrid = [...host.querySelectorAll('.grid')].find((g) => g.previousElementSibling?.textContent === 'Made with this studio');
    expect(demoGrid.children).toHaveLength(6);
    expect(host.querySelector('video')).toBeNull();
    expect(cards().length).toBeGreaterThan(0);
    const more = [...host.querySelectorAll('button')].find((b) => /^Show \d+ more$/.test(b.textContent.trim()));
    await act(async () => { more.click(); });
    expect(demoGrid.children).toHaveLength(Math.min(12, demos[LESSON_ID].length));
  });

  it('creates a video only when a card is opened, and links on to Explore', async () => {
    await mount();
    const demoGrid = [...host.querySelectorAll('.grid')].find((g) => g.previousElementSibling?.textContent === 'Made with this studio');
    const clipIndex = demos[LESSON_ID].findIndex((d) => d.kind === 'clip');
    await act(async () => { demoGrid.children[clipIndex].click(); });
    const video = document.body.querySelector('video');
    expect(video).toBeTruthy();
    expect(video.getAttribute('src')).toBe(demos[LESSON_ID][clipIndex].video);
    const explore = [...host.querySelectorAll('button')].find((b) => /More examples in Explore/.test(b.textContent));
    await act(async () => { explore.click(); });
    expect(navigate).toHaveBeenCalledWith('explore');
  });

  it('shows nothing extra for a lesson with no curated examples', async () => {
    await mount('21-agents-and-automation::13-smart-video-scheduler');
    expect(host.textContent).not.toContain('Made with this studio');
  });

  it('sends "Try this" to the lesson\'s own studio, not the track default', async () => {
    const id = '18-video-studios::07-lip-sync-studio'; // the Video Studios track defaults to video, this lesson is lipsync
    await mount(id);
    const demoGrid = [...host.querySelectorAll('.grid')].find((g) => g.previousElementSibling?.textContent === 'Made with this studio');
    await act(async () => { demoGrid.children[demos[id].findIndex((d) => d.kind === 'clip')].click(); });
    const tryBtn = [...document.body.querySelectorAll('button')].find((b) => /^Try this in/.test(b.textContent.trim()));
    await act(async () => { tryBtn.click(); });
    expect(openStyleInStudio).toHaveBeenCalledTimes(1);
    expect(openStyleInStudio.mock.calls[0][0].route).toBe('lipsync');
  });

  it('uses the page-specific heading where one is set', async () => {
    await mount('22-getting-started-and-library::04-smart-video-academy');
    expect(host.textContent).toContain('From the course');
    expect(host.textContent).not.toContain('Made with this studio');
  });
});
