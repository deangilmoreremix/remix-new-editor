import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createPersonalizeStore } from '../personalizeStore.js';
import { startPersonalizeRails, stopPersonalizeRails } from '../personalizeRails.js';
import { defaultDraft } from '../personalizeDraft.js';
import { isApprovalStale } from '../personalizeStore.js';

const CARD = (extra = '', frameExtra = '') => `
  <article class="mmx-card" ${extra}>
    <div data-mmx-card-media><div class="mmx-frame" ${frameExtra} style="width:380px;height:214px"><video></video></div></div>
    <h3>Title</h3>
    <div data-mmx-card-actions><button class="view">View prompt</button><button class="pz">Personalize</button></div>
  </article>`;

let store;
const tick = (ms = 200) => vi.advanceTimersByTimeAsync(ms);

beforeEach(() => {
    document.body.className = 'landing-page';
  vi.useFakeTimers();
  globalThis.IntersectionObserver = class {
    constructor(cb) { this.cb = cb; }
    observe(el) { this.cb([{ target: el, isIntersecting: true }]); }
    unobserve() {}
    disconnect() {}
  };
  globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
  store = createPersonalizeStore({ load: defaultDraft, save: () => {} });
});

afterEach(() => {
  stopPersonalizeRails();
  vi.useRealTimers();
  document.body.innerHTML = '';
  document.body.style.overflow = '';
});

describe('personalize sidebar on template cards', () => {
  it('only the landing page gets rails: studio and guide pages never do', async () => {
    document.body.className = 'studio-page';
    document.body.innerHTML = CARD() + '<div class="sg-tour" data-pz-frame><video></video></div>';
    startPersonalizeRails({ store, onPreviewApprove: vi.fn(), onPractice: vi.fn() });
    await tick();
    expect(document.querySelectorAll('[data-pz-rail]')).toHaveLength(0);
    document.body.className = 'landing-page';
  });

  it('adds one collapsed sidebar inside each template card frame', async () => {
    document.body.innerHTML = CARD() + CARD();
    startPersonalizeRails({ store });
    expect(document.querySelectorAll('.mmx-frame > [data-pz-rail]')).toHaveLength(2);
    const tab = document.querySelector('[data-pz-rail] button');
    expect(tab.getAttribute('aria-expanded')).toBe('false');
    expect(document.querySelector('[data-pz-rail] [role=group]').style.display).toBe('none');
  });

  it('does not touch the card\'s buttons, title or any markup outside the video frame', () => {
    document.body.innerHTML = CARD();
    const card = document.querySelector('.mmx-card');
    const before = [...card.children].map((c) => c.querySelector('.mmx-frame') ? '' : c.outerHTML).join('|');
    startPersonalizeRails({ store });
    const after = [...card.children].map((c) => c.querySelector('.mmx-frame') ? '' : c.outerHTML).join('|');
    expect(after).toBe(before);
    expect(card.querySelector('[data-mmx-card-actions]').outerHTML).toContain('View prompt');
  });

  it('skips opted-out frames (before/after, decorative) and non-demo videos', () => {
    document.body.innerHTML = CARD('data-no-personalize') + CARD('', 'data-no-personalize') +
      '<div class="mmx-frame" data-no-personalize id="hero"></div><div class="landing-video"></div>';
    startPersonalizeRails({ store });
    expect(document.querySelectorAll('[data-pz-rail]')).toHaveLength(0);
  });

  it('only the video frame of a template card (.mmx-card .mmx-frame) gets a rail', () => {
    document.body.innerHTML = '<div class="mmx-frame" id="loose"></div><div data-pz-frame id="marked"></div>' + CARD();
    startPersonalizeRails({ store });
    expect(document.querySelectorAll('[data-pz-rail]')).toHaveLength(1);
    expect(document.querySelector('#loose [data-pz-rail], #marked [data-pz-rail]')).toBeNull();
  });

  const stageRoot = () => document.querySelector('[data-pz-stage-root]');
  const openTab = () => document.querySelector('[data-pz-rail] button').click();

  it('opens a pop-out stage with the form beside a full-size video, and never covers the card', () => {
    document.body.innerHTML = CARD();
    startPersonalizeRails({ store });
    const frame = document.querySelector('.mmx-frame');
    frame.querySelector('video').src = 'https://cdn.example.com/demo.mp4';
    openTab();
    const stage = stageRoot();
    expect(stage).not.toBeNull();
    expect(stage.parentElement).toBe(document.body);                       // over the page, not inside the card
    const dialog = stage.querySelector('[role=dialog]');
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(dialog.querySelector('[role=group] input[id$="-firstName"]')).not.toBeNull(); // the existing form, reparented
    const video = dialog.querySelector('[data-pz-stage] video');
    expect(video.getAttribute('src')).toBe('https://cdn.example.com/demo.mp4');            // the same clip
    expect(video.muted).toBe(true);
    expect(frame.querySelector('[data-pz-rail] [role=group]')).toBeNull();                 // nothing inside the card frame covers it
    expect(dialog.querySelector('[data-pz-viewbar]').style.display).toBe('flex');          // Before/After/Split sits on the stage
    expect(document.body.style.overflow).toBe('hidden');
  });

  it('two columns on a desktop viewport: form 340px, video fills the rest', () => {
    document.body.innerHTML = CARD();
    window.matchMedia = vi.fn().mockReturnValue({ matches: false });
    startPersonalizeRails({ store });
    openTab();
    const dialog = stageRoot().querySelector('[role=dialog]');
    expect(dialog.style.flexDirection).toBe('row');
    expect(dialog.children[0].style.width).toBe('340px');
    delete window.matchMedia;
  });

  it('phones get a bottom sheet with the video on top', () => {
    document.body.innerHTML = CARD();
    window.matchMedia = vi.fn().mockReturnValue({ matches: true });
    startPersonalizeRails({ store });
    openTab();
    const dialog = stageRoot().querySelector('[role=dialog]');
    const [form, video] = dialog.children;
    expect(dialog.style.flexDirection).toBe('column');
    expect(Number(video.style.order)).toBeLessThan(Number(form.style.order));
    expect(video.style.flex).toContain('40%');
    delete window.matchMedia;
  });

  it('the stage video frame never gets its own rail, and shows the same overlays', async () => {
    document.body.innerHTML = CARD('', 'data-mmx-slug="perfume"');
    startPersonalizeRails({ store });
    openTab();
    store.setInput('firstName', 'Dana');
    await tick(400);
    expect(document.querySelectorAll('[data-pz-rail]')).toHaveLength(1);
    expect(document.querySelector('[data-pz-stage] [data-pz-rail]')).toBeNull();
    expect(document.querySelector('[data-pz-stage]').dataset.mmxSlug).toBe('perfume');
    expect(document.querySelector('[data-pz-stage] [data-pz-overlay]')).not.toBeNull();
  });

  it('closes with the X, Escape or the backdrop, hands the form back to the card and restores focus', () => {
    document.body.innerHTML = CARD();
    startPersonalizeRails({ store });
    const tab = document.querySelector('[data-pz-rail] button');
    const reopen = () => { tab.focus(); tab.click(); expect(stageRoot()).not.toBeNull(); };
    tab.focus(); tab.click();
    expect(tab.getAttribute('aria-expanded')).toBe('true');
    expect(document.activeElement.id).toMatch(/-firstName$/);
    document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(stageRoot()).toBeNull();
    expect(document.activeElement).toBe(tab);
    expect(document.querySelector('[data-pz-rail] [role=group]').style.display).toBe('none'); // form is back in the card, hidden
    expect(document.body.style.overflow).toBe('');
    reopen();
    stageRoot().querySelector('[aria-label="Close personalize sidebar"]').click();
    expect(stageRoot()).toBeNull();
    reopen();
    stageRoot().dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    expect(stageRoot()).toBeNull();
  });

  it('Escape closes the stage even from the Before/After/Split bar', () => {
    document.body.innerHTML = CARD();
    startPersonalizeRails({ store });
    openTab();
    const viewBtn = stageRoot().querySelector('[data-pz-viewbar] button');
    viewBtn.focus();
    viewBtn.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(stageRoot()).toBeNull();
  });

  it('restores the page scroll value it found and resumes the card video it paused', () => {
    document.body.style.overflow = 'scroll';
    document.body.innerHTML = CARD();
    document.body.style.overflow = 'scroll';
    const video = document.querySelector('.mmx-frame video');
    Object.defineProperty(video, 'paused', { configurable: true, value: false });
    video.pause = vi.fn(); video.play = vi.fn().mockResolvedValue();
    startPersonalizeRails({ store });
    openTab();
    expect(document.body.style.overflow).toBe('hidden');
    expect(video.pause).toHaveBeenCalled();
    document.querySelector('[data-pz-stage-root] [aria-label="Close personalize sidebar"]').click();
    expect(document.body.style.overflow).toBe('scroll');
    expect(video.play).toHaveBeenCalled();
  });

  it('"Preview and approve" closes the stage first so the full preview is not hidden under it', async () => {
    document.body.innerHTML = CARD();
    const onPreviewApprove = vi.fn().mockResolvedValue(true);
    startPersonalizeRails({ store, onPreviewApprove });
    openTab();
    [...stageRoot().querySelectorAll('button')].find((b) => b.textContent.startsWith('Preview and approve')).click();
    expect(stageRoot()).toBeNull();
    expect(onPreviewApprove).toHaveBeenCalledTimes(1);
  });

  it('crossing the phone breakpoint while open drops the desktop column border', () => {
    document.body.innerHTML = CARD();
    window.matchMedia = vi.fn().mockReturnValue({ matches: false });
    startPersonalizeRails({ store });
    openTab();
    const form = stageRoot().querySelector('[role=dialog]').children[0];
    expect(form.style.borderRight).toContain('1px');
    window.matchMedia = vi.fn().mockReturnValue({ matches: true });
    window.dispatchEvent(new Event('resize'));
    expect(form.style.borderRight).toMatch(/^(0|0px)$/);
    delete window.matchMedia;
  });

  it('overlays come back on the stage after closing and reopening', async () => {
    document.body.innerHTML = CARD('', 'data-mmx-slug="perfume"');
    startPersonalizeRails({ store });
    openTab();
    store.setInput('firstName', 'Dana');
    await tick(400);
    expect(document.querySelector('[data-pz-stage] [data-pz-overlay]')).not.toBeNull();
    document.querySelector('[data-pz-stage-root] [aria-label="Close personalize sidebar"]').click();
    await tick(400);
    openTab();
    await tick(400);
    expect(document.querySelector('[data-pz-stage] [data-pz-overlay]')?.textContent).toContain('Dana');
  });

  it('a stage video that fails to load falls back to the poster', () => {
    document.body.innerHTML = CARD();
    const cardVideo = document.querySelector('.mmx-frame video');
    cardVideo.src = 'https://cdn.example.com/demo.mp4';
    cardVideo.poster = 'https://cdn.example.com/poster.jpg';
    startPersonalizeRails({ store });
    openTab();
    const v = document.querySelector('[data-pz-stage] video');
    v.dispatchEvent(new Event('error'));
    expect(document.querySelector('[data-pz-stage] video')).toBeNull();
    expect(document.querySelector('[data-pz-stage]').style.backgroundImage).toContain('poster.jpg');
  });

  it('uses the card video\'s <source> children when it has no currentSrc yet', () => {
    document.body.innerHTML = CARD();
    const cardVideo = document.querySelector('.mmx-frame video');
    cardVideo.innerHTML = '<source src="https://cdn.example.com/a.webm" type="video/webm"><source src="https://cdn.example.com/a.mp4" type="video/mp4">';
    cardVideo.canPlayType = (t) => (t === 'video/mp4' ? 'probably' : '');
    startPersonalizeRails({ store });
    openTab();
    expect(document.querySelector('[data-pz-stage] video').getAttribute('src')).toBe('https://cdn.example.com/a.mp4');
  });

  it('shows the poster when the card has no video at all (poster-mode or reduced motion)', () => {
    document.body.innerHTML = CARD().replace('<video></video>', '<img class="mmx-poster" src="https://cdn.example.com/p.jpg">');
    startPersonalizeRails({ store });
    openTab();
    expect(document.querySelector('[data-pz-stage] video')).toBeNull();
    expect(document.querySelector('[data-pz-stage]').style.backgroundImage).toContain('p.jpg');
  });

  it('stopping the rails while the stage is open removes it and unlocks the page', () => {
    document.body.innerHTML = CARD();
    startPersonalizeRails({ store });
    openTab();
    stopPersonalizeRails();
    expect(stageRoot()).toBeNull();
    expect(document.body.style.overflow).toBe('');
  });

  it('typing in one card personalizes every card (shared state, live overlays)', async () => {
    document.body.innerHTML = CARD() + CARD();
    startPersonalizeRails({ store });
    document.querySelector('[data-pz-rail] button').click();
    const input = document.querySelector('[data-pz-stage-root] input[id$="-firstName"]');
    input.value = 'Jordan';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await tick();
    const frames = [...document.querySelectorAll('.mmx-frame')];
    expect(frames.every((f) => f.querySelector('[data-pz-overlay]')?.textContent.includes('Jordan'))).toBe(true);
    const otherInput = document.querySelectorAll('.mmx-card')[1].querySelector('input[id$="-firstName"]');
    expect(otherInput.value).toBe('Jordan');
  });

  it('keeps clicks and keys inside the sidebar from reaching a clickable card', () => {
    document.body.innerHTML = CARD();
    const card = document.querySelector('.mmx-card');
    const seen = [];
    ['click', 'keydown'].forEach((t) => card.addEventListener(t, () => seen.push(t)));
    startPersonalizeRails({ store });
    const tab = document.querySelector('[data-pz-rail] button');
    tab.click();
    document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
    expect(seen).toEqual([]);
  });

  it('Clear removes the overlays; later frames still get a sidebar', async () => {
    document.body.innerHTML = CARD();
    startPersonalizeRails({ store });
    store.useSample();
    await tick();
    expect(document.querySelector('[data-pz-overlay]')).not.toBeNull();
    store.clear();
    await tick();
    expect(document.querySelector('[data-pz-overlay]')).toBeNull();
    document.body.insertAdjacentHTML('beforeend', CARD());
    await tick();
    expect(document.querySelectorAll('[data-pz-rail]')).toHaveLength(2);
  });

  it('disconnects the auto-demo observers of removed frames, and all of them on stop', async () => {
    const made = [];
    globalThis.IntersectionObserver = class { constructor() { this.disconnect = vi.fn(); made.push(this); } observe() {} unobserve() {} };
    document.body.innerHTML = CARD() + CARD();
    startPersonalizeRails({ store });
    await tick();
    expect(made.length).toBeGreaterThan(0);
    document.querySelector('.mmx-card').remove();
    document.body.appendChild(document.createElement('div')); // a mutation, so the rails rescan
    await tick();
    expect(made.some((io) => io.disconnect.mock.calls.length > 0)).toBe(true);
    stopPersonalizeRails();
    for (const io of made) expect(io.disconnect).toHaveBeenCalled();
  });

  it('is idempotent', () => {
    document.body.innerHTML = CARD();
    startPersonalizeRails({ store });
    startPersonalizeRails({ store });
    expect(document.querySelectorAll('[data-pz-rail]')).toHaveLength(1);
  });
});

describe('Before / After / Split preview and approve', () => {
  const setup = async () => {
    document.body.innerHTML = CARD();
    startPersonalizeRails({ store });
    store.setInput('firstName', 'Dana');
    await tick(300);
    return document.querySelector('.mmx-frame');
  };
  const layer = (f) => f.querySelector('[data-pz-overlay]');

  it('shows a compare bar on the video once details exist, and hides the overlays on Before', async () => {
    const frame = await setup();
    const bar = frame.querySelector('[data-pz-viewbar]');
    expect(bar.style.display).toBe('flex');
    expect(layer(frame).style.visibility).toBe('visible');
    [...bar.querySelectorAll('button')].find((b) => b.textContent === 'Before').click();
    await tick(10);
    expect(layer(frame).style.visibility).toBe('hidden');
    [...bar.querySelectorAll('button')].find((b) => b.textContent === 'After').click();
    await tick(10);
    expect(layer(frame).style.visibility).toBe('visible');
  });

  it('Split clips the overlays at the divider and the divider moves from the keyboard', async () => {
    const frame = await setup();
    store.setView('split');
    await tick(10);
    expect(layer(frame).style.clipPath).toBe('inset(0 0 0 50%)');
    const handle = frame.querySelector('[data-pz-divider] [role=slider]');
    handle.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    await tick(10);
    expect(store.get().splitPos).toBe(55);
    expect(layer(frame).style.clipPath).toBe('inset(0 0 0 55%)');
    store.setView('after');
    await tick(10);
    expect(frame.querySelector('[data-pz-divider]')).toBeNull();
  });

  it('approve pins the details and flags a later change', async () => {
    await setup();
    store.approve();
    expect(store.get().approved).toBe(true);
    expect(isApprovalStale(store.get())).toBe(false);
    store.setInput('company', 'Globex');
    expect(isApprovalStale(store.get())).toBe(true);
  });

  it('the compare bar leaves the card buttons alone', async () => {
    const before = document.body.innerHTML = CARD();
    const actions = document.querySelector('[data-mmx-card-actions]').outerHTML;
    startPersonalizeRails({ store });
    store.setInput('firstName', 'Dana');
    await tick(300);
    expect(document.querySelector('[data-mmx-card-actions]').outerHTML).toBe(actions);
    expect(before).toBeTruthy();
  });
});

describe('first-touch demo, one-field start and status chip', () => {
  it('cycles sample people without saving, then restores; a real action stops it', async () => {
    const saves = [];
    store = createPersonalizeStore({ load: () => ({ ...defaultDraft(), enabled: null }), save: (s) => saves.push(s) });
    store.startDemo();
    expect(store.get().demoing).toBe(true);
    const first = store.get().inputs.firstName;
    await tick(1600);
    expect(store.get().inputs.firstName).not.toBe(first);
    expect(saves).toHaveLength(0);
    store.setInput('firstName', 'Dana');
    expect(store.get().demoing).toBe(false);
    expect(store.get().inputs.firstName).toBe('Dana');
    await tick(5000);
    expect(store.get().inputs.firstName).toBe('Dana');
  });

  it('does not run when the visitor already chose', () => {
    store = createPersonalizeStore({ load: () => ({ ...defaultDraft(), enabled: false }), save: () => {} });
    store.startDemo();
    expect(store.get().demoing).toBeUndefined();
  });

  it('opens with website + first name only, and shows a chip counting the demos', async () => {
    document.body.innerHTML = CARD() + CARD();
    startPersonalizeRails({ store });
    const panel = document.querySelector('[data-pz-rail] [role=group]');
    const more = [...panel.children].find((c) => c.style.display === 'none' && c.querySelector('input[placeholder="Acme Co"]'));
    expect(more).toBeTruthy();
    expect(panel.querySelector(':scope > div input[placeholder="Alex"]')).not.toBeNull();
    store.setInput('firstName', 'Dana');
    await tick(300);
    const chip = document.querySelector('[data-pz-chip]');
    expect(chip.style.display).toBe('flex');
    expect(chip.textContent).toContain('2 demos');
    chip.querySelector('button').click();
    expect(chip.style.display).toBe('none');
  });
});

describe('Preview and approve hand-off', () => {
  it('shows the button and passes this card and the typed details to the handler', async () => {
    document.body.innerHTML = CARD();
    const onPreviewApprove = vi.fn().mockResolvedValue(true);
    startPersonalizeRails({ store, onPreviewApprove });
    store.setInput('firstName', 'Dana');
    store.setInput('company', 'Globex');
    const btn = [...document.querySelectorAll('[data-pz-rail] button')].find((b) => b.textContent.startsWith('Preview and approve'));
    btn.click();
    expect(onPreviewApprove).toHaveBeenCalledTimes(1);
    const [frame, state] = onPreviewApprove.mock.calls[0];
    expect(frame.classList.contains('mmx-frame')).toBe(true);
    expect(state.inputs.firstName).toBe('Dana');
  });

  it('shows that it is opening, ignores repeat clicks, then restores the button', async () => {
    document.body.innerHTML = CARD();
    let finish;
    const onPreviewApprove = vi.fn(() => new Promise((r) => { finish = r; }));
    startPersonalizeRails({ store, onPreviewApprove });
    const btn = [...document.querySelectorAll('[data-pz-rail] button')].find((b) => b.textContent.startsWith('Preview and approve'));
    btn.click();
    btn.click();
    expect(onPreviewApprove).toHaveBeenCalledTimes(1);
    expect(btn.textContent).toBe('Opening…');
    expect(btn.getAttribute('aria-busy')).toBe('true');
    finish(true);
    // Timers are faked for every test in this file, so a real setTimeout would never fire: let the hand-off settle instead.
    await vi.advanceTimersByTimeAsync(0);
    expect(btn.textContent).toBe('Preview and approve →');
    expect(btn.disabled).toBe(false);
  });

  it('maps details to the modal client profile', async () => {
    const { clientFromDetails } = await import('../personalizeHandoff.js');
    expect(clientFromDetails({ inputs: { firstName: 'Dana', company: 'Globex', title: 'CEO', painPoint: 'Book more demos' }, website: 'https://globex.com/' }))
      .toEqual({ name: 'Dana', businessName: 'Globex', productService: 'CEO', callToAction: 'Book more demos', offer: 'Book more demos', website: 'https://globex.com/' });
  });
});
