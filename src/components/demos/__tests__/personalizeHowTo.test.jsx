import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { PersonalizeHowTo } from '../DemoDetailModal.jsx';

describe('PersonalizeHowTo (in-app demo modal)', () => {
  it('starts collapsed with no video, so nothing is downloaded', () => {
    const { container } = render(<PersonalizeHowTo />);
    expect(container.querySelector('video')).toBeNull();
    const toggle = screen.getByRole('button', { name: /how personalizing works/i });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(toggle.textContent).toContain('3:45');
  });

  it('opens a captioned video that preloads nothing, and the toggle controls it', () => {
    const { container } = render(<PersonalizeHowTo />);
    const toggle = screen.getByRole('button', { name: /how personalizing works/i });
    fireEvent.click(toggle);
    const video = container.querySelector('video');
    expect(video).not.toBeNull();
    expect(video.getAttribute('preload')).toBe('none');
    expect(video.getAttribute('src')).toBe('/promo-videos/smartvideo-platform-tour.mp4#t=177,402');
    expect(video.querySelector('track[kind="captions"]').getAttribute('src')).toBe('/promo-videos/smartvideo-platform-tour.vtt');
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(toggle.getAttribute('aria-controls')).toBe(video.id);
    fireEvent.click(toggle);
    expect(container.querySelector('video')).toBeNull();
  });

  it('pauses and resets at the chapter end', () => {
    const { container } = render(<PersonalizeHowTo />);
    fireEvent.click(screen.getByRole('button', { name: /how personalizing works/i }));
    const video = container.querySelector('video');
    video.pause = vi.fn();
    video.currentTime = 402;
    fireEvent(video, new Event('timeupdate'));
    expect(video.pause).toHaveBeenCalled();
    expect(video.currentTime).toBe(177);
  });
});
