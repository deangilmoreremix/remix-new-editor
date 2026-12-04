// "Made free in your browser" — how many styles one video can get from the Personalization modal.
//
// A count strip (animated designs, scenes, caption looks, transitions, headlines, logo reveals, photo
// styles, colour looks, layouts, video shapes), then three galleries behind tabs: the 32 caption looks
// (filterable by group), the full-screen scenes and the transitions. The Captions, Scenes and
// Transitions count tiles open their tab. Every clip plays over the same sample clip, so they compare.
//
// Ported from the OpenHiggsBolt landing page (components/landing/FreeStylesShowcase.tsx). The counts and
// the look lists are generated there from the app's own registries; copy the four JSON files and the
// public/landing/caption-looks and public/landing/design-looks folders across when they change.

import counts from '../../../data/freeStyleCounts.json';
import looks from '../../../data/captionLooks.json';
import designs from '../../../data/designLooks.json';
import { createMediaFrame, cleanupFrames, revealOnScroll } from './minimax/mediaFrame.js';
import { injectMinimaxStyles, escapeHtml } from './minimax/ui.js';

const INITIAL = 12;

const scenes = designs.filter((d) => d.group === 'scene');
const transitions = designs.filter((d) => d.group === 'transition');
const TABS = [
  { id: 'captions', label: 'Captions', count: looks.length },
  { id: 'scene', label: 'Scenes', count: scenes.length },
  { id: 'transition', label: 'Transitions', count: transitions.length },
];
/** Count tiles that open a gallery tab. */
const TILE_TAB = { captions: 'captions', scenes: 'scene', transitions: 'transition' };

const GROUPS = ['all', ...Array.from(new Set(looks.map((l) => l.group)))];
const groupLabel = (g) => (g === 'all' ? 'All' : looks.find((l) => l.group === g)?.groupLabel ?? g);

const pillClass = (active, size = 'md') => {
  const pad = size === 'lg' ? 'px-5 py-2 text-sm font-bold' : 'px-4 py-1.5 text-sm font-semibold';
  const look = active
    ? 'border-cyan-300 bg-cyan-300/15 text-white'
    : 'border-white/15 bg-white/[0.04] text-white/70 hover:bg-white/[0.08]';
  return `rounded-full border ${pad} ${look} transition focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70`;
};

const SHOW_ALL_CLASS =
  'rounded-full border border-white/15 bg-white/[0.04] px-6 py-3 text-sm font-bold text-white transition hover:bg-white/[0.08] focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70';

function lookKind(look) {
  if (look.groupLabel === 'Scenes') return 'Scene';
  if (look.groupLabel === 'Transitions') return 'Transition';
  return 'Caption look';
}

function createLookCard(look) {
  const card = document.createElement('article');
  card.className =
    'mmx-card mmx-reveal group flex flex-col overflow-hidden rounded-2xl border border-white/10 bg-white/[0.03]';
  card.setAttribute('data-look', look.id);

  card.appendChild(
    createMediaFrame(
      { slug: look.id, title: look.name, videoSrc: look.video, posterSrc: look.poster },
      {
        mode: 'hover',
        ratio: 16 / 9,
        className: 'w-full',
        ariaLabel: `${lookKind(look)} "${look.name}" over a sample clip`,
      },
    ),
  );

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
      const target = TILE_TAB[c.id];
      const body = `
        <p class="text-4xl font-black text-white">${escapeHtml(c.value)}</p>
        <p class="mt-1 text-sm font-bold text-white/90">${escapeHtml(c.label)}</p>
        <p class="mt-1 text-xs leading-5 text-white/65">${escapeHtml(c.note)}</p>`;
      return `<li class="rounded-2xl border border-white/10 bg-white/[0.03]">${
        target
          ? `<button type="button" data-open-tab="${target}" class="block h-full w-full rounded-2xl p-5 text-left transition hover:bg-white/[0.06] focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70">${body}</button>`
          : `<div class="p-5">${body}</div>`
      }</li>`;
    })
    .join('');

  section.innerHTML = `
    <div class="container mx-auto max-w-7xl px-5 sm:px-6">
      <div class="mx-auto max-w-3xl text-center">
        <p class="text-sm font-semibold uppercase tracking-[0.3em] text-cyan-300">Made free in your browser</p>
        <h2 id="free-styles-heading" class="mt-4 text-3xl font-black leading-[1.08] tracking-tight text-white md:text-4xl lg:text-5xl">Endless ways to make one video yours.</h2>
        <p class="mx-auto mt-5 max-w-2xl text-base leading-relaxed text-gray-400 md:text-lg">
          Pick a layout, a photo style, a look, captions, scenes and animated designs in the Personalization modal. The video is
          rendered right in your browser, so there is no sign-up, no upload to a server and no render credits.
        </p>
      </div>

      <ul class="mt-12 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5" aria-label="What you can mix">${tiles}</ul>

      <div class="mt-16" data-gallery>
        <div class="flex flex-wrap gap-2" role="tablist" aria-label="Style gallery" data-tabs></div>
        <div role="tabpanel" data-panel>
          <h3 class="mt-8 text-2xl font-black text-white" data-panel-title></h3>
          <p class="mt-2 max-w-2xl text-sm text-white/70" data-panel-note></p>
          <div class="mt-6 flex flex-wrap gap-2" role="group" aria-label="Caption group" data-groups></div>
          <div class="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3" data-grid></div>
          <div class="mt-10 text-center" data-more></div>
        </div>
      </div>
    </div>
  `;

  const gallery = section.querySelector('[data-gallery]');
  const tabsHost = section.querySelector('[data-tabs]');
  const title = section.querySelector('[data-panel-title]');
  const note = section.querySelector('[data-panel-note]');
  const groupsHost = section.querySelector('[data-groups]');
  const grid = section.querySelector('[data-grid]');
  const moreHost = section.querySelector('[data-more]');

  let tab = 'captions';
  let group = 'all';
  let showAll = false;
  let disposeReveal = () => {};

  const openTab = (t) => {
    tab = t;
    group = 'all';
    showAll = false;
    render();
  };

  section.querySelectorAll('[data-open-tab]').forEach((button) => {
    button.addEventListener('click', () => {
      openTab(button.getAttribute('data-open-tab'));
      gallery.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  });

  function render() {
    tabsHost.replaceChildren(
      ...TABS.map((t) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.setAttribute('role', 'tab');
        button.setAttribute('aria-selected', String(tab === t.id));
        button.className = pillClass(tab === t.id, 'lg');
        button.textContent = `${t.label} (${t.count})`;
        button.addEventListener('click', () => {
          if (tab !== t.id) openTab(t.id);
        });
        return button;
      }),
    );

    let list;
    let moreLabel = '';
    if (tab === 'captions') {
      title.textContent = `${looks.length} caption looks`;
      note.textContent =
        'Each plays the same sentence over the same clip, so you can compare them. The “Your brand” looks use the business’s own colours; here they show a sample brand.';
      groupsHost.hidden = false;
      groupsHost.replaceChildren(
        ...GROUPS.map((g) => {
          const button = document.createElement('button');
          button.type = 'button';
          button.setAttribute('aria-pressed', String(group === g));
          button.className = pillClass(group === g);
          button.textContent = groupLabel(g);
          button.addEventListener('click', () => {
            if (group === g) return;
            group = g;
            showAll = false;
            render();
          });
          return button;
        }),
      );
      const filtered = group === 'all' ? looks : looks.filter((l) => l.group === group);
      list = showAll || group !== 'all' ? filtered : filtered.slice(0, INITIAL);
      if (group === 'all' && !showAll && filtered.length > INITIAL) moreLabel = `Show all ${filtered.length} caption looks`;
    } else {
      const designList = tab === 'scene' ? scenes : transitions;
      title.textContent = `${designList.length} ${tab === 'scene' ? 'full-screen scenes' : 'transitions'}`;
      note.textContent =
        tab === 'scene'
          ? 'Each opens a video as an animated scene built from a sample brand’s name, logo and colours, then cuts to the clip.'
          : 'Each plays over the same sample clip, so you can compare how they cut in.';
      groupsHost.hidden = true;
      groupsHost.replaceChildren();
      list = showAll ? designList : designList.slice(0, INITIAL);
      if (!showAll && designList.length > INITIAL) {
        moreLabel = `Show all ${designList.length} ${tab === 'scene' ? 'scenes' : 'transitions'}`;
      }
    }

    moreHost.replaceChildren();
    if (moreLabel) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = SHOW_ALL_CLASS;
      button.textContent = moreLabel;
      button.addEventListener('click', () => {
        showAll = true;
        render();
      });
      moreHost.appendChild(button);
    }

    disposeReveal();
    cleanupFrames(grid);
    grid.replaceChildren();
    const fragment = document.createDocumentFragment();
    list.forEach((look) => fragment.appendChild(createLookCard(look)));
    grid.appendChild(fragment);
    disposeReveal = revealOnScroll(grid.querySelectorAll('.mmx-reveal'), { stagger: 45 });
  }

  render();

  section.cleanup = () => {
    disposeReveal();
    cleanupFrames(section);
  };

  return section;
}

export default FreeStylesSection;
