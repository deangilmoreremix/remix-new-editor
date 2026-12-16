import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

// .btn-enhanced sets `position: relative` (unlayered, so it beats Tailwind's `.absolute`). If the reels' speaker
// button gets it, the button drops to the top-left corner of the video frame.
describe('landing section button enhancement', () => {
  it('does not add btn-enhanced to the self-positioned sound toggle', () => {
    const src = readFileSync('src/components/landing/LandingPage.jsx', 'utf8');
    const line = src.split('\n').find((l) => l.includes("classList.add('btn-enhanced')"));
    expect(line).toBeTruthy();
    expect(line).toContain(':not([data-sound-toggle])');
  });
});
