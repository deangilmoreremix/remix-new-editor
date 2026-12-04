import { describe, it, expect, afterEach } from 'vitest';
import { PersonalizationTourSection } from '../sections/PersonalizationTourSection.jsx';
import { PERSONALIZATION_TOUR, formatTourDuration } from '../../../data/personalizationTour.js';

afterEach(() => { document.body.innerHTML = ''; });

describe('Personalization walkthrough section', () => {
  it('renders its heading, the tour length and a play button, with no video downloaded yet', () => {
    const s = PersonalizationTourSection();
    expect(s.id).toBe('personalization-tour');
    expect(s.getAttribute('aria-labelledby')).toBe('personalization-tour-heading');
    expect(s.querySelector('#personalization-tour-heading').textContent).toMatch(/personalized video/i);
    expect(s.textContent).toContain(`Personalization walkthrough · ${formatTourDuration(PERSONALIZATION_TOUR.full.seconds)}`);
    expect(s.querySelector('button[aria-label^="Play video"]')).not.toBeNull();
    expect(s.querySelector('video')).toBeNull();
  });

  it('has the same frame as the other landing demo sections', () => {
    const s = PersonalizationTourSection();
    expect(s.className).toContain('py-20');
    expect(s.className).toContain('bg-[#020205]');
    expect(s.querySelector('h2 .text-cyan-400.italic')).not.toBeNull();
  });

  it('shows the full tour plus one explained card for every chapter, with the tour selected first', () => {
    const s = PersonalizationTourSection();
    const tiles = [...s.querySelectorAll('[data-pt-id]')];
    expect(tiles).toHaveLength(1 + PERSONALIZATION_TOUR.chapters.length);
    expect(tiles[0].getAttribute('data-pt-id')).toBe('full-tour');
    expect(tiles[0].getAttribute('aria-pressed')).toBe('true');
    expect(tiles.slice(1).every((t) => t.getAttribute('aria-pressed') === 'false')).toBe(true);
    for (const chapter of PERSONALIZATION_TOUR.chapters) {
      const tile = s.querySelector(`[data-pt-id="${chapter.key}"]`);
      expect(tile.textContent).toContain(chapter.title);
      expect(tile.textContent).toContain(chapter.summary);
      expect(tile.querySelector('img').getAttribute('src')).toBe(chapter.poster);
    }
  });

  it('picking a chapter switches the player, starts that clip and explains it', () => {
    const s = PersonalizationTourSection();
    document.body.appendChild(s);
    const chapter = PERSONALIZATION_TOUR.chapters.find((c) => c.key === 'scrape-website');

    s.querySelector(`[data-pt-id="${chapter.key}"]`).click();

    const video = s.querySelector('[data-pt-stage] video');
    expect(video.getAttribute('src')).toBe(chapter.mp4);
    expect(video.controls).toBe(true);
    expect(s.querySelector('[data-pt-name]').textContent).toContain(chapter.title);
    expect(s.querySelector('[data-pt-desc]').textContent).toBe(chapter.summary);
    expect(s.querySelector(`[data-pt-id="${chapter.key}"]`).getAttribute('aria-pressed')).toBe('true');
    expect(s.querySelector('[data-pt-id="full-tour"]').getAttribute('aria-pressed')).toBe('false');
  });

  it('the full tour plays with captions; only one video is ever on the page', () => {
    const s = PersonalizationTourSection();
    document.body.appendChild(s);
    s.querySelector('[data-pt-stage] button').click();
    const video = s.querySelector('[data-pt-stage] video');
    expect(video.getAttribute('src')).toBe(PERSONALIZATION_TOUR.full.mp4);
    expect(video.querySelector('track[kind="captions"]').getAttribute('src')).toBe(PERSONALIZATION_TOUR.full.captions);

    s.querySelector('[data-pt-id="format"]').click();
    expect(s.querySelectorAll('video')).toHaveLength(1);
  });

  it('links each video to its related guides, the Personalizer guide and the Academy track', () => {
    const s = PersonalizationTourSection();
    s.querySelector('[data-pt-id="entry"]').click();
    const hrefs = [...s.querySelectorAll('[data-pt-guides] a')].map((a) => a.getAttribute('href'));
    expect(hrefs).toEqual(['/studios/lead-finder/', '/studios/personalizer/']);
    expect(s.querySelector('a[href="/studios/personalizer/"]')).not.toBeNull();
    expect(s.querySelector('a[href="/academy/track/16-studio-tours"]')).not.toBeNull();
  });

  it('cleanup pauses the playing video', () => {
    const s = PersonalizationTourSection();
    document.body.appendChild(s);
    s.querySelector('[data-pt-stage] button').click();
    const video = s.querySelector('video');
    let paused = false;
    video.pause = () => { paused = true; };
    s.cleanup();
    expect(paused).toBe(true);
  });
});
