// [remix] The Feature demos dialog: lists every demo clip, plays the chosen one, closes on Escape, and keeps editor shortcuts out.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import { FeatureDemosModal, GUIDE_HREF, LESSON_HREF } from '../components/workspace/feature-demos-modal';
import manifest from '../../data/timelineClips.json';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let host: HTMLDivElement;
const onClose = vi.fn();
const player = () => document.querySelector('[data-testid="feature-demo-player"]') as HTMLVideoElement;

beforeEach(() => {
  onClose.mockClear();
  // jsdom has no media playback: a no-op play() is enough for the component's autoplay on choose.
  HTMLMediaElement.prototype.play = vi.fn(() => Promise.resolve());
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => { root.render(<FeatureDemosModal onClose={onClose} />); });
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe('FeatureDemosModal', () => {
  it('lists every demo clip and starts on the first', () => {
    const buttons = document.querySelectorAll('[data-testid^="feature-demo-"]:not([data-testid="feature-demo-player"])');
    expect(buttons).toHaveLength(manifest.clips.length);
    expect(player().getAttribute('src')).toBe(`/timeline-demo/${manifest.clips[0].file}`);
    expect(document.querySelector('[role="dialog"]')?.getAttribute('aria-label')).toBe('Feature demos');
  });

  it('plays the clip that is chosen, with its title and summary', () => {
    const lead = manifest.clips.find((c) => c.id === 'lead-generator')!;
    act(() => { (document.querySelector('[data-testid="feature-demo-lead-generator"]') as HTMLButtonElement).click(); });
    expect(player().getAttribute('src')).toBe(`/timeline-demo/${lead.file}`);
    expect(document.body.textContent).toContain(lead.summary);
    expect(document.querySelector('[data-testid="feature-demo-lead-generator"]')?.getAttribute('aria-pressed')).toBe('true');
  });

  it('links to the guide and the Academy lesson', () => {
    const hrefs = [...document.querySelectorAll('.cg-modal__footer a')].map((a) => a.getAttribute('href'));
    expect(hrefs).toEqual([GUIDE_HREF, LESSON_HREF]);
  });

  it('closes on Escape and keeps editor shortcuts from firing behind it', () => {
    const shortcut = vi.fn();
    document.addEventListener('keydown', shortcut);
    act(() => { document.querySelector('[data-testid="feature-demo-library"]')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'b', bubbles: true })); });
    expect(shortcut).not.toHaveBeenCalled();
    document.removeEventListener('keydown', shortcut);
    act(() => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
