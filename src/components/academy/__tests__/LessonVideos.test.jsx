import React from 'react';
import { describe, it, expect, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { LessonVideos } from '../LessonVideos.jsx';
import { STUDIO_TOURS_LESSONS } from '../../../data/academy/studioTours.js';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let root;
let host;
const render = async (node) => {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => { root.render(node); });
};
afterEach(async () => {
  if (root) await act(async () => root.unmount());
  host?.remove();
  root = null;
});

describe('Studio Tours lesson videos', () => {
  it('shows a player for every video of a lesson, with the title and explanation, and loads none of them', async () => {
    const lesson = STUDIO_TOURS_LESSONS[0];
    await render(<LessonVideos assetIds={lesson.relatedAssetIds} />);
    const videos = host.querySelectorAll('video');
    expect(videos).toHaveLength(lesson.relatedAssetIds.length);
    videos.forEach((v) => {
      expect(v.controls).toBe(true);
      expect(v.getAttribute('preload')).toBe('none');
      expect(v.getAttribute('src')).toMatch(/^\/personalization-tour\/.*\.mp4$/);
      expect(v.getAttribute('poster')).toMatch(/\.webp$/);
    });
    expect(host.textContent).toContain('Search by name and location');
    expect(host.textContent).toContain('Paste a business website');
  });

  it('shows nothing for a lesson with no videos or unknown assets', async () => {
    await render(<LessonVideos assetIds={['nope', undefined]} />);
    expect(host.querySelector('[data-testid="lesson-videos"]')).toBeNull();
    await act(async () => root.unmount());
    await render(<LessonVideos />);
    expect(host.querySelector('video')).toBeNull();
  });
});
