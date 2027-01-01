import { describe, it, expect, vi } from 'vitest';
import { CustomerStoriesSection } from '../sections/CustomerStoriesSection.jsx';

describe('CustomerStoriesSection', () => {
  it('shows ten captioned videos and pauses the others when one plays', () => {
    const videos = [...CustomerStoriesSection().querySelectorAll('video')];
    expect(videos).toHaveLength(10);
    videos.forEach((v) => expect(v.querySelector('track[kind="captions"]').getAttribute('src')).toMatch(/^\/testimonials\/.+\.vtt$/));

    const pauses = videos.map((v) => (v.pause = vi.fn()));
    videos[1].dispatchEvent(new Event('play'));
    expect(pauses[1]).not.toHaveBeenCalled();
    expect(pauses[0]).toHaveBeenCalled();
  });
});
