// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { mountAskSmartVideo } from '../AskSmartVideo.js';
import { personalizationVideos } from '../../../data/personalizationTour.js';

async function open(page) {
  document.body.innerHTML = '';
  mountAskSmartVideo({ navigate: () => {}, getPage: () => page });
  document.querySelector('[data-ask="launcher"]').click();
  // The studio guide loads lazily; wait for it.
  for (let i = 0; i < 100; i++) {
    if (document.querySelector('[data-ask="log"] details, [data-ask="log"] video')) break;
    await new Promise((r) => setTimeout(r, 50));
  }
  await new Promise((r) => setTimeout(r, 100));
  return document.querySelector('[data-ask="log"]');
}

describe('Ask SmartVideo shows the personalization walkthrough', () => {
  beforeEach(() => { sessionStorage.clear(); });

  it('personalizer: a player that starts on the full tour and does not download until played', async () => {
    const log = await open('#/personalizer');
    const vids = [...log.querySelectorAll('video')];
    const wt = vids.find((v) => v.getAttribute('aria-label') === `${personalizationVideos()[0].title} video`);
    expect(wt, 'walkthrough video').toBeTruthy();
    expect(wt.getAttribute('src')).toBe('/personalization-tour/tour.mp4');
    expect(wt.preload).toBe('none');
  });

  it('the picker swaps the clip and the explanation', async () => {
    const log = await open('#/personalizer');
    const pick = log.querySelector('select[aria-label="Choose a walkthrough video"]');
    expect(pick).toBeTruthy();
    const chapter = personalizationVideos().find((v) => v.key === 'entry');
    pick.value = chapter.key;
    pick.dispatchEvent(new Event('change'));
    const v = log.querySelector(`video[aria-label="${chapter.title} video"]`);
    expect(v.getAttribute('src')).toBe(chapter.mp4);
    expect(log.textContent).toContain(chapter.summary);
  });

  it('a studio that does not use the modal gets no walkthrough', async () => {
    const log = await open('#/audio');
    expect(log.querySelector('select[aria-label="Choose a walkthrough video"]')).toBeNull();
  });
});

describe('Ask SmartVideo shows a studio promo video', () => {
  beforeEach(() => { sessionStorage.clear(); });

  it('smartwarmupai: a promo player that does not download until played', async () => {
    const log = await open('#/smartwarmupai');
    const promo = log.querySelector('[data-ask-promo]');
    expect(promo, 'promo block').toBeTruthy();
    const v = promo.querySelector('video');
    expect(v.getAttribute('src')).toBe('/promo-videos/smartwarmupai-promo.mp4');
    expect(v.preload).toBe('none');
    expect(promo.textContent).not.toMatch(/\$\d/);
  });

  it('a studio without a promo shows none', async () => {
    const log = await open('#/personalizer');
    expect(log.querySelector('[data-ask-promo]')).toBeNull();
  });
});
