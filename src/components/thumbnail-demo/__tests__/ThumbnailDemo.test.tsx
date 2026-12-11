// @vitest-environment jsdom
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';

// Pictures never load in jsdom; the page must still draw its layouts and explain what is left off.
vi.mock('../../../features/personalization/components/social-publishing/thumbnail/designer/designerAssets', async (orig) => {
  const real = await orig<Record<string, unknown>>();
  return { ...real, loadImage: () => new Promise(() => { /* never resolves */ }) };
});

import ThumbnailDemo, { SAMPLE_CONTACTS } from '../ThumbnailDemo';

describe('Thumbnail demo page', () => {
  it('shows how it works, the live demo, six contacts and every field with a tip', () => {
    render(<ThumbnailDemo />);
    expect(screen.getByRole('heading', { name: /One video\. A personal thumbnail for every contact/ })).toBeTruthy();
    expect(screen.getAllByRole('listitem').length).toBeGreaterThanOrEqual(4);
    expect(within(screen.getByTestId('demo-grid')).getAllByRole('figure')).toHaveLength(SAMPLE_CONTACTS.length);
    expect(screen.getAllByTestId('hint-button').length).toBeGreaterThan(10);
  });

  it('puts the chosen contact on the thumbnail, with no unresolved token', () => {
    render(<ThumbnailDemo />);
    expect(screen.getByTestId('demo-text').textContent).toContain('Priya');
    fireEvent.click(screen.getByRole('radio', { name: /Marcus/ }));
    const text = screen.getByTestId('demo-text').textContent ?? '';
    expect(text).toContain('Marcus');
    expect(text).not.toMatch(/\{\{|undefined|null/);
  });

  it('leaves out what is missing instead of inventing it', () => {
    render(<ThumbnailDemo />);
    fireEvent.click(screen.getByRole('radio', { name: 'Special offer' }));
    fireEvent.click(screen.getByLabelText('First name', { selector: 'input' }));
    const text = screen.getByTestId('demo-text').textContent ?? '';
    expect(text).not.toContain('Priya');
    expect(screen.getByTestId('demo-missing').textContent).toMatch(/never made up|Everything this layout can show/);
  });

  it('opens the free designer only when asked, and the video section only when a video is given', () => {
    const { rerender } = render(<ThumbnailDemo />);
    expect(screen.queryByTestId('demo-designer')).toBeNull();
    expect(screen.queryByTestId('demo-video')).toBeNull();
    fireEvent.click(screen.getByTestId('open-designer'));
    expect(screen.getByTestId('demo-designer')).toBeTruthy();
    rerender(<ThumbnailDemo videoSrc="/thumbnail-tour/tour.mp4" captionsSrc="/thumbnail-tour/tour.vtt" />);
    expect(screen.getByTestId('demo-video').querySelector('track')?.getAttribute('src')).toBe('/thumbnail-tour/tour.vtt');
  });
});
