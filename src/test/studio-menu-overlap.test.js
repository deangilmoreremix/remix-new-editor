// The model list in Upscale and Video Tools must be stacked above the upload card, and phone full screen must
// keep every page (not only ones with a studio header) clear of the Menu button.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(p, 'utf8');

describe('nothing covers the model list or the page heading', () => {
  it.each(['src/components/UpscaleStudio.js', 'src/components/VideoToolsStudio.js'])('%s stacks its list above the card', (p) => {
    expect(read(p)).toMatch(/Wrapper\.className = 'relative z-50 [^']*animate-fade-in-up'/);
  });

  it('phone full screen clears the Menu button on every page', () => {
    expect(read('src/styles/global.css')).toMatch(/\[data-studio-chrome="shown"\]\) #content-area \{\s*padding-top: 60px !important;/);
  });
});

describe('on phones the help button leaves the main button clear', () => {
  it('sits on the right edge, half way up', () => {
    expect(read('src/features/ask-smartvideo/AskSmartVideo.js')).toContain('max-sm:bottom-1/2 max-sm:right-0');
  });
});
