import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { PageContext } from '../context.js';
import { VideoPlayer, withPlayerPoster } from '../components.jsx';

const html = (video_url, preview) => renderToStaticMarkup(
  <PageContext.Provider value={{ page: { id: 'p', title: 'T', video_url }, tokens: {}, handlers: {}, preview }}>
    <VideoPlayer />
  </PageContext.Provider>,
);

describe('VideoPlayer', () => {
  it('plays a just-picked local file (blob:) only in the editor and previews', () => {
    expect(html('blob:https://app.test/abc', true)).toContain('src="blob:https://app.test/abc"');
    expect(html('blob:https://app.test/abc', false)).not.toContain('blob:');
  });
  it('plays https videos on published pages', () => {
    expect(html('https://cdn.test/a.mp4', false)).toContain('src="https://cdn.test/a.mp4"');
    expect(html('http://cdn.test/a.mp4', true)).not.toContain('http://cdn.test');
  });
});

describe('withPlayerPoster', () => {
  it('adds a contact\'s https cover to the personal player link', () => {
    const out = withPlayerPoster('https://smartvid.app/watch/abc12345?embed=1&c=c1', 'https://cdn.test/cover.jpg');
    expect(new URL(out).searchParams.get('posterUrl')).toBe('https://cdn.test/cover.jpg');
    expect(new URL(out).searchParams.get('c')).toBe('c1');
  });
  it('keeps a relative player link relative', () => {
    expect(withPlayerPoster('/watch/abc12345?embed=1', 'https://cdn.test/c.jpg')).toBe('/watch/abc12345?embed=1&posterUrl=https%3A%2F%2Fcdn.test%2Fc.jpg');
  });
  it('ignores a missing or non-https cover', () => {
    const src = 'https://smartvid.app/watch/abc12345?embed=1';
    expect(withPlayerPoster(src, '')).toBe(src);
    expect(withPlayerPoster(src, 'http://cdn.test/c.jpg')).toBe(src);
    expect(withPlayerPoster(src, 'javascript:alert(1)')).toBe(src);
  });
});
