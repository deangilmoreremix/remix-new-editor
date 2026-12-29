// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { videoThumb } from '../openViralViewer.js';

const policy = () => document.head.querySelector('meta[name="referrer"]')?.content;

describe('a thumbnail that is a video.twimg.com video', () => {
  it('asks without the site address until the first frame is there', () => {
    const video = videoThumb(['https://video.twimg.com/a.mp4'], () => {}, () => {});
    expect(policy()).toBe('no-referrer');
    video.dispatchEvent(new Event('loadeddata'));
    expect(policy()).toBe('strict-origin-when-cross-origin');
  });

  it('gives the address back once an address fails and the next is elsewhere', () => {
    const video = videoThumb(['https://video.twimg.com/b.mp4', 'https://x.test/b.mp4'], () => {}, () => {});
    video.dispatchEvent(new Event('error'));
    expect(policy()).toBe('strict-origin-when-cross-origin');
  });
});
