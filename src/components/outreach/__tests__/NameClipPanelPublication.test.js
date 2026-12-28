// @vitest-environment jsdom
// VO-09 repair A + B at the screen: an ineligible clip warns and keeps the AI greeting; removing / replacing a published clip is a pending
// change that keeps "Publish again" visible; a failed republication leaves the previously published snapshot alone. Synthetic data only.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createNameClipPanel } from '../NameClipPanel.js';
import { defaultDraft } from '../../../lib/outreach/draft.js';
import { withClip, usableClips } from '../../../lib/outreach/nameClips.js';

const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
const button = (label) => { const b = el('button', '', label); b.type = 'button'; return b; };
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const tick = () => new Promise((r) => setTimeout(r, 5));
const take = (over = {}) => ({ blob: new Blob(['x'], { type: 'video/webm' }), duration: 2, hasAudio: true, type: 'camera', ...over });

let draft; let panel; let publish; let n = 0;
const redraw = () => { document.body.replaceChildren(panel.render()); };

function setup({ videoSeconds = 30, publishImpl } = {}) {
  draft = defaultDraft();
  draft.video = { url: 'https://files.test/main.mp4', duration: videoSeconds };
  draft.contacts = [{ id: 'c1', firstName: 'Jane', email: 'j@a.test' }, { id: 'c2', firstName: 'Omar', email: 'o@b.test' }];
  draft.campaign = { id: 'camp1', links: [] };
  publish = vi.fn(publishImpl || (async () => true));
  panel = createNameClipPanel({
    getDraft: () => draft, persist: () => {}, rerender: redraw, ui: { el, button },
    openRecorder: async () => {}, upload: async (f) => `https://files.test/${(n += 1)}-${f.name}`,
    measure: async () => ({ peakDb: -3, loudnessDb: -18 }), probe: async () => null, publish, advanceDelayMs: 0, now: () => '2026-01-01T00:00:00.000Z',
  });
  redraw();
}
const publishedSet = () => { draft.nameClipsPublished = Object.fromEntries(Object.entries(usableClips(draft)).map(([id, c]) => [id, c.url])); };
beforeEach(() => { document.body.replaceChildren(); });

describe('A. a clip that cannot fit the shared recording', () => {
  it('warns, says the prospect keeps the AI greeting, and offers shorten/replace or use-the-AI-greeting; clips that fit are untouched', async () => {
    setup({ videoSeconds: 4 });
    await panel.handleTake(draft.contacts[0], take({ duration: 2 })); await tick(); await tick();
    await panel.handleTake(draft.contacts[1], take({ duration: 5 })); await tick(); await tick();
    expect($('[data-name-clip-message]').textContent).toMatch(/Saved for Omar, but it is not used/);
    const warning = $('[data-name-clip-ineligible-warning]');
    expect(warning.textContent).toMatch(/1 recorded clip does not fit in your shared recording.*Omar/);
    expect(warning.textContent).toMatch(/still get the AI greeting/);
    expect($('[data-name-clip-row="c2"]').getAttribute('data-name-clip-ineligible')).toBe('too-long-for-recording');
    expect($('[data-name-clip-row="c2"]').textContent).toMatch(/Omar hears the AI greeting/);
    expect($('[data-name-clip-record="c2"]').textContent).toBe('Record a shorter clip');
    expect($('[data-name-clip-use-greeting="c2"]')).toBeTruthy();
    expect($('[data-name-clip-use-greeting="c1"]')).toBeNull();
    expect($('[data-name-clip-row="c1"]').getAttribute('data-name-clip-ineligible')).toBeNull();
    expect($('[data-name-clips-summary]').textContent).toMatch(/1 do not fit/);
    expect(Object.keys(usableClips(draft))).toEqual(['c1']);
  });

  it('"Use the AI greeting instead" clears the clip that cannot play and the warning goes away', async () => {
    setup({ videoSeconds: 4 });
    await panel.handleTake(draft.contacts[1], take({ duration: 5 })); await tick(); await tick();
    $('[data-name-clip-use-greeting="c2"]').click(); await tick();
    expect(draft.nameClips.c2).toBeUndefined();
    expect($('[data-name-clip-ineligible-warning]')).toBeNull();
  });
});

describe('B. removing, replacing and republishing recorded names', () => {
  async function published() {
    setup();
    await panel.handleTake(draft.contacts[0], take({ duration: 2 })); await tick(); await tick();
    await panel.handleTake(draft.contacts[1], take({ duration: 2 })); await tick(); await tick();
    publishedSet(); redraw();
    return { ...draft.nameClipsPublished };
  }

  it('nothing is pending, and no "Publish again", while the published video matches the clips', async () => {
    await published();
    expect($('[data-name-clip-publish]')).toBeNull();
    expect($$('[data-name-clip-pending]')).toHaveLength(0);
  });

  it('REMOVE: the snapshot is kept, the row is pending, "Publish again" stays visible, and the message does not say the published video changed', async () => {
    const snap = await published();
    $('[data-name-clip-remove="c1"]').click(); await tick();
    expect(draft.nameClipsPublished).toEqual(snap);
    expect($('[data-name-clip-row="c1"]').getAttribute('data-state')).toBe('missing');
    expect($('[data-name-clip-row="c1"] [data-name-clip-pending]').getAttribute('data-name-clip-pending')).toBe('removed');
    expect($('[data-name-clip-publish]')).toBeTruthy();
    const msg = $('[data-name-clip-message]').textContent;
    expect(msg).toMatch(/published video still plays it until you publish again/);
    expect(msg).not.toMatch(/hear the campaign.s greeting again/);
    expect($('[data-name-clip-row="c1"]').textContent).toMatch(/published video still plays your earlier clip/);
  });

  it('REMOVING the LAST published clip still offers Publish again (the review finding)', async () => {
    setup();
    await panel.handleTake(draft.contacts[0], take()); await tick(); await tick();
    publishedSet(); redraw();
    $('[data-name-clip-remove="c1"]').click(); await tick();
    expect(Object.keys(draft.nameClips)).toEqual([]);
    expect($('[data-name-clip-publish]')).toBeTruthy();
  });

  it('REPLACE: the new clip is pending, the snapshot still names the old clip, Publish again is visible', async () => {
    const snap = await published();
    await panel.handleTake(draft.contacts[0], take({ duration: 3 })); await tick(); await tick();
    expect(draft.nameClips.c1.duration).toBe(3);
    expect(draft.nameClipsPublished).toEqual(snap);
    expect($('[data-name-clip-row="c1"] [data-name-clip-pending]').getAttribute('data-name-clip-pending')).toBe('replaced');
    expect($('[data-name-clip-row="c1"]').textContent).toMatch(/not published yet/);
    expect($('[data-name-clip-publish]')).toBeTruthy();
  });

  it('REPUBLISH SUCCESS: the studio updates the snapshot and everything is clean again', async () => {
    await published();
    $('[data-name-clip-remove="c1"]').click(); await tick();
    publish.mockImplementationOnce(async () => { publishedSet(); return true; }); // what generateCampaign does after publishVideo
    $('[data-name-clip-publish]').click(); await tick(); await tick();
    expect(publish).toHaveBeenCalledTimes(1);
    expect($('[data-name-clip-message]').textContent).toMatch(/Published again/);
    expect($('[data-name-clip-publish]')).toBeNull();
    expect(Object.keys(draft.nameClipsPublished)).toEqual(['c2']);
  });

  it('REPUBLISH FAILURE (returns false, or throws): the snapshot and the previous video are untouched, the change stays pending, Publish again stays', async () => {
    for (const impl of [async () => false, async () => { throw new Error('network down'); }]) {
      const snap = await published();
      publish.mockImplementation(impl);
      $('[data-name-clip-remove="c1"]').click(); await tick();
      $('[data-name-clip-publish]').click(); await tick(); await tick();
      expect(draft.nameClipsPublished).toEqual(snap);
      expect($('[data-name-clip-message]').textContent).toMatch(/did not finish.*already published is unchanged/);
      expect($('[data-name-clip-publish]')).toBeTruthy();
      expect($('[data-name-clip-row="c1"] [data-name-clip-pending]')).toBeTruthy();
    }
  });

  it('before any campaign exists nothing is published, so there is nothing pending to publish', () => {
    setup(); draft.campaign = null;
    draft.nameClips = withClip({}, draft.contacts[0], { url: 'https://files.test/a.webm', duration: 2 });
    redraw();
    expect($('[data-name-clip-publish]')).toBeNull();
    expect($('[data-name-clips]').textContent).toMatch(/used when you generate the campaign/);
  });
});
