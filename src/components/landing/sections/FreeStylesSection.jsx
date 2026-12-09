// "Made free in your browser" — how much the Personalization modal can mix, then the caption looks,
// full-screen scenes and transitions as short clips.
//
// The counts come from src/data/freeStyleCounts.json (counted from the app's own registries); the clips are
// the caption layer and the design library rendered over one sample clip, so they can be compared like for like.
// Rendering a personalized video happens in the visitor's browser, so none of it needs an account, a server
// render or credits. Playback is hover (desktop) / tap (mobile) through the shared governor in minimax/mediaFrame.js.

import counts from '../../../data/freeStyleCounts.json';
import captionLooks from '../../../data/captionLooks.json';
import designLooks from '../../../data/designLooks.json';
import { createMediaFrame, cleanupFrames, revealOnScroll } from './minimax/mediaFrame.js';
import { injectMinimaxStyles, escapeHtml } from './minimax/ui.js';

const INITIAL = 12;

const scenes = designLooks.filter((d) => d.group === 'scene');
const transitions = designLooks.filter((d) => d.group === 'transition');

const TABS = [
  { id: 'captions', label: 'Captions', items: captionLooks },
  { id: 'scene', label: 'Scenes', items: scenes },
  { id: 'transition', label: 'Transitions', items: transitions },
];

// Count tiles that open a gallery tab.
const TILE_TAB = { captions: 'captions', scenes: 'scene', transitions: 'transition' };

const CAPTION_GROUPS = ['all', ...new Set(captionLooks.map((l) => l.group))];
const groupLabel = (g) =>
  g === 'all' ? 'All' : captionLooks.find((l) => l.group === g)?.groupLabel || g;

const kindOf = (look) =>
  look.groupLabel === 'Scenes' ? 'Scene' : look.groupLabel === 'Transitions' ? 'Transition' : 'Caption look';

const PILL_ON = 'border-cyan-300 bg-cyan-300/15 text-white';
const PILL_OFF = 'border-white/15 bg-white/[0.04] text-white/70 hover:bg-white/[0.08]';

function createLookCard(look) {
  const card = document.createElement('article');
  card.className =
    'mmx-card mmx-reveal flex flex-col overflow-hidden rounded-2xl border border-white/10 bg-white/[0.03]';
  card.setAttribute('data-look', look.id);

  const frame = createMediaFrame(
    { slug: `free-style-${look.id}`, title: look.name, videoSrc: look.video, posterSrc: look.poster },
    {
      mode: 'hover',
      ratio: 16 / 9,
      className: 'w-full',
      ariaLabel: `${kindOf(look)} "${look.name}" over a sample clip`,
    },
  );
  card.appendChild(frame);

  const body = document.createElement('div');
  body.className = 'flex flex-1 flex-col p-4';
  body.innerHTML = `
    <div class="flex items-baseline justify-between gap-3">
      <h3 class="text-base font-bold text-white">${escapeHtml(look.name)}</h3>
      <span class="shrink-0 text-xs text-white/65">${escapeHtml(look.groupLabel)}</span>
    </div>
    ${look.description ? `<p class="mt-1 text-sm text-white/75">${escapeHtml(look.description)}</p>` : ''}
    ${
      look.bestFor
        ? `<p class="mt-3 text-xs text-white/65">Best for ${escapeHtml(look.bestFor.toLowerCase())} · ${escapeHtml(look.font || '')}</p>`
        : ''
    }
  `;
  card.appendChild(body);
  return card;
}

export function FreeStylesSection() {
  injectMinimaxStyles();

  const section = document.createElement('section');
  section.id = 'free-styles';
  section.className = 'relative overflow-hidden border-y border-white/10 bg-[#050505] py-20 md:py-28';
  section.setAttribute('aria-labelledby', 'free-styles-heading');
  section.setAttribute('data-testid', 'free-styles');

  const tiles = counts
    .map((c) => {
      const body = `
        <p class="text-4xl font-black text-white">${escapeHtml(c.value)}</p>
        <p class="mt-1 text-sm font-bold text-white/90">${escapeHtml(c.label)}</p>
        <p class="mt-1 text-xs leading-5 text-white/65">${escapeHtml(c.note)}</p>`;
      const target = TILE_TAB[c.id];
      return `<li class="rounded-2xl border border-white/10 bg-white/[0.03]">${
        target
          ? `<button type="button" data-open-tab="${target}" class="block h-full w-full p-5 text-left transition hover:bg-white/[0.06] focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70">${body}</button>`
          : `<div class="p-5">${body}</div>`
      }</li>`;
    })
    .join('');

  section.innerHTML = `
    <div class="container mx-auto max-w-7xl px-5 sm:px-6">
      <div class="mmx-reveal mx-auto mb-12 max-w-3xl text-center">
        <p class="text-sm font-semibold uppercase tracking-[0.3em] text-cyan-300">Made free in your browser</p>
        <h2 id="free-styles-heading" class="mt-4 text-3xl font-black leading-[1.08] tracking-tight text-white md:text-4xl lg:text-5xl">Endless ways to make one video yours.</h2>
        <p class="mt-5 text-base leading-relaxed text-gray-400 md:text-lg">Pick a layout, a photo style, a look, captions, scenes and animated designs in the Personalization modal. The video is rendered right in your browser, so there is no sign-up, no upload to a server and no render credits.</p>
      </div>
      <ul class="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5" aria-label="What you can mix">${tiles}</ul>
      <div class="mt-16">
        <div class="flex flex-wrap gap-2" role="tablist" aria-label="Style gallery" data-tabs></div>
        <div role="tabpanel" data-panel>
          <h3 class="mt-8 text-2xl font-black text-white" data-panel-title></h3>
          <p class="mt-2 max-w-2xl text-sm text-white/70" data-panel-intro></p>
          <div class="mt-6 flex flex-wrap gap-2" role="group" aria-label="Caption group" data-groups></div>
          <div class="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3" data-grid></div>
          <div class="mt-10 text-center" data-more></div>
        </div>
      </div>
    </div>
  `;

  const tabsHost = section.querySelector('[data-tabs]');
  const titleEl = section.querySelector('[data-panel-title]');
  const introEl = section.querySelector('[data-panel-intro]');
  const groupsHost = section.querySelector('[data-groups]');
  const grid = section.querySelector('[data-grid]');
  const moreHost = section.querySelector('[data-more]');

  let tab = 'captions';
  let group = 'all';
  let showAll = false;
  let disposeReveal = () => {};

  const pill = (label, on, size) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `rounded-full border font-bold transition ${size} ${on ? PILL_ON : PILL_OFF}`;
    b.textContent = label;
    return b;
  };

  function currentList() {
    const items = TABS.find((t) => t.id === tab).items;
    return tab === 'captions' && group !== 'all' ? items.filter((l) => l.group === group) : items;
  }

  function openTab(next) {
    tab = next;
    group = 'all';
    showAll = false;
    render();
  }

  function renderChrome() {
    tabsHost.replaceChildren();
    TABS.forEach((t) => {
      const b = pill(`${t.label} (${t.items.length})`, tab === t.id, 'px-5 py-2 text-sm');
      b.setAttribute('role', 'tab');
      b.setAttribute('aria-selected', String(tab === t.id));
      b.setAttribute('data-tab', t.id);
      b.addEventListener('click', () => openTab(t.id));
      tabsHost.appendChild(b);
    });

    const items = TABS.find((t) => t.id === tab).items;
    if (tab === 'captions') {
      titleEl.textContent = `${items.length} caption looks`;
      introEl.textContent =
        'Each plays the same sentence over the same clip, so you can compare them. The “Your brand” looks use the business’s own colours; here they show a sample brand.';
    } else if (tab === 'scene') {
      titleEl.textContent = `${items.length} full-screen scenes`;
      introEl.textContent =
        'Each opens a video as an animated scene built from a sample brand’s name, logo and colours, then cuts to the clip.';
    } else {
      titleEl.textContent = `${items.length} transitions`;
      introEl.textContent = 'Each plays over the same sample clip, so you can compare how they cut in.';
    }

    groupsHost.replaceChildren();
    groupsHost.hidden = tab !== 'captions';
    if (tab === 'captions') {
      CAPTION_GROUPS.forEach((g) => {
        const b = pill(groupLabel(g), group === g, 'px-4 py-1.5 text-sm');
        b.setAttribute('aria-pressed', String(group === g));
        b.setAttribute('data-group', g);
        b.addEventListener('click', () => {
          group = g;
          showAll = false;
          render();
        });
        groupsHost.appendChild(b);
      });
    }
  }

  function render() {
    disposeReveal();
    cleanupFrames(grid);
    grid.replaceChildren();
    renderChrome();

    const list = currentList();
    // A filtered caption group is short, so it always shows in full.
    const everything = showAll || (tab === 'captions' && group !== 'all');
    const shown = everything ? list : list.slice(0, INITIAL);
    const fragment = document.createDocumentFragment();
    shown.forEach((look) => fragment.appendChild(createLookCard(look)));
    grid.appendChild(fragment);
    disposeReveal = revealOnScroll(grid.querySelectorAll('.mmx-reveal'), { stagger: 45 });

    moreHost.replaceChildren();
    if (!everything && list.length > INITIAL) {
      const noun = tab === 'captions' ? 'caption looks' : tab === 'scene' ? 'scenes' : 'transitions';
      const button = document.createElement('button');
      button.type = 'button';
      button.className =
        'btn-enhanced rounded-full border border-white/15 bg-white/[0.04] px-6 py-3 text-sm font-bold text-white transition hover:bg-white/[0.08] focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70';
      button.textContent = `Show all ${list.length} ${noun}`;
      button.addEventListener('click', () => {
        showAll = true;
        render();
      });
      moreHost.appendChild(button);
    }
  }

  section.querySelectorAll('[data-open-tab]').forEach((el) => {
    el.addEventListener('click', () => {
      openTab(el.getAttribute('data-open-tab'));
      tabsHost.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
    });
  });

  render();

  // The heading block starts hidden (.mmx-reveal) and only the cards are revealed by render(), so reveal it too.
  const disposeHeaderReveal = revealOnScroll(section.querySelectorAll(':scope > .container > .mmx-reveal'));

  section.cleanup = () => {
    disposeReveal();
    disposeHeaderReveal();
    cleanupFrames(section);
  };

  return section;
}

export default FreeStylesSection;
