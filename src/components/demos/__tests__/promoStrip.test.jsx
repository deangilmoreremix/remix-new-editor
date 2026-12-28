import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { PromoStrip } from '../DemoDetailModal.jsx';

describe('PromoStrip (in-app demo modal)', () => {
  it('starts collapsed with no video, so nothing is downloaded', () => {
    const { container } = render(<PromoStrip />);
    expect(container.querySelector('video')).toBeNull();
    const toggle = screen.getByRole('button', { name: /product overviews/i });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(toggle.textContent).toContain('(3)');
  });

  it('opens three captioned videos that preload nothing, and closes them again', () => {
    const { container } = render(<PromoStrip />);
    const toggle = screen.getByRole('button', { name: /product overviews/i });
    fireEvent.click(toggle);
    const videos = [...container.querySelectorAll('video')];
    expect(videos).toHaveLength(3);
    videos.forEach((video) => {
      expect(video.getAttribute('preload')).toBe('none');
      expect(video.getAttribute('src')).toMatch(/^\/promo-videos\/.+\.mp4$/);
      expect(video.querySelector('track[kind="captions"]').getAttribute('src')).toMatch(/\.vtt$/);
    });
    expect(container.textContent).toContain('SmartWarmupAI');
    expect(container.textContent).toContain('Video Outreach');
    expect(container.textContent).toContain('Viral');
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(toggle);
    expect(container.querySelector('video')).toBeNull();
  });

  it('carries no price or offer wording', () => {
    const { container } = render(<PromoStrip />);
    fireEvent.click(screen.getByRole('button', { name: /product overviews/i }));
    expect(container.textContent).not.toMatch(/\$|offer|upgrade|lifetime|free|included/i);
  });
});
