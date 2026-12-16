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
import designClips from '../../../data/designClips.json';
import styleClips from '../../../data/styleClips.json';
import soundClips from '../../../data/soundClips.json';
import libraryDesigns from '../../../data/libraryDesigns.json';
import libraryGroupLabels from '../../../data/libraryGroupLabels.json';
import { createMediaFrame, cleanupFrames, revealOnScroll } from './minimax/mediaFrame.js';
import { injectMinimaxStyles, escapeHtml } from './minimax/ui.js';

const INITIAL = 12;
// A filtered group up to this size shows in full; a bigger one (the library's charts, for instance) starts at INITIAL like the rest.
const GROUP_FULL_MAX = 40;
const DESIGN_GROUP_LABELS = libraryGroupLabels;
const libraryGroupLabel = (g) => DESIGN_GROUP_LABELS[g] || g;
// What the card says it is: where it lives and, for the full-frame ones, that it plays without footage behind it.
const libraryBadge = (look) => `${look.groupLabel}${look.mode === 'standalone' ? ' · plays on its own' : ''}`;

// The Timeline Editor library's own animations, listed by scripts/generate-library-designs.mjs under the same groups. Each plays as a
// clip over the sample footage once one has been rendered (scripts/generate-library-design-clips.mjs), otherwise it is the library's
// still poster; the badge on the card names its category.
const libraryItems = libraryDesigns.map((d) => ({ ...d, groupLabel: libraryGroupLabel(d.group), library: true }));
const scenes = [...designLooks.filter((d) => d.group === 'scene'), ...libraryItems.filter((d) => d.group === 'scene')];
const transitions = [...designLooks.filter((d) => d.group === 'transition'), ...libraryItems.filter((d) => d.group === 'transition')];

// Every animated design in one gallery: the registry's categories, then the scenes and transitions that already had clips.
const DESIGN_GROUPS = Object.entries(DESIGN_GROUP_LABELS);
const designLabel = (g) => DESIGN_GROUPS.find(([id]) => id === g)?.[1] || g;
const allDesigns = [
  ...designClips.map((c) => ({ ...c, group: c.category, groupLabel: designLabel(c.category) })),
  ...libraryItems.filter((d) => d.group !== 'scene' && d.group !== 'transition'),
  ...scenes,
  ...transitions,
];

const styleItems = (group) => styleClips.filter((c) => c.group === group);
const SOUND_GROUPS = [...new Set(soundClips.map((s) => s.group))].map((g) => [g, soundClips.find((s) => s.group === g).groupLabel]);

// One entry per gallery tab. `groups` adds a filter row; `kind: 'audio'` shows play buttons instead of video clips.
const TABS = [
  {
    id: 'captions', label: 'Captions', items: captionLooks, noun: 'caption looks',
    groups: [...new Set(captionLooks.map((l) => l.group))].map((g) => [g, captionLooks.find((l) => l.group === g)?.groupLabel || g]),
    title: (n) => `${n} caption looks`,
    intro: 'Each plays the same sentence over the same clip, so you can compare them. The “Your brand” looks use the business’s own colours; here they show a sample brand.',
  },
  {
    id: 'scene', label: 'Scenes', items: scenes, noun: 'scenes',
    title: (n) => `${n} full-screen scenes`,
    intro: 'Each opens a video as an animated scene built from a sample brand’s name, logo and colours, then cuts to the clip.',
  },
  {
    id: 'transition', label: 'Transitions', items: transitions, noun: 'transitions',
    title: (n) => `${n} transitions`,
    intro: 'Each plays over the same sample clip, so you can compare how they cut in.',
  },
  {
    id: 'designs', label: 'Animated designs', items: allDesigns, groups: DESIGN_GROUPS.filter(([g]) => allDesigns.some((d) => d.group === g)), noun: 'designs',
    title: (n) => `${n} animated designs`,
    intro: 'Headlines, logo reveals, lower thirds, effects, charts, scenes and transitions. Most play over the same sample clip, so you can compare them; items marked \u201cplays on its own\u201d show the animation by itself.',
  },
  {
    id: 'headlines', label: 'Animated headlines', items: allDesigns.filter((d) => d.group === 'animated-headline'), noun: 'headlines',
    title: (n) => `${n} animated headlines`,
    intro: 'Kinetic, typed, glitch and brush-stroke text. Most play over the same sample clip; items marked \u201cplays on its own\u201d show the animation by itself.',
  },
  {
    id: 'logos', label: 'Logo reveals', items: allDesigns.filter((d) => d.group === 'logo-reveal'), noun: 'logo reveals',
    title: (n) => `${n} logo reveals`,
    intro: 'Your logo, animated in. Most play over the same sample clip so you can compare them; a few show a still picture.',
  },
  {
    id: 'looks', label: 'Colour looks', items: styleItems('looks'), noun: 'colour looks',
    title: (n) => `${n} colour looks`,
    intro: 'The same clip with each look applied, from warm and cinematic to black & white and film stocks.',
  },
  {
    id: 'photo', label: 'Photo styles', items: styleItems('photo'), noun: 'photo styles',
    title: (n) => `${n} photo styles`,
    intro: 'How a product or service photo sits on the video: floating card, polaroid, collage, split screen and more.',
  },
  {
    id: 'layout', label: 'Layouts', items: styleItems('layout'), noun: 'layouts',
    title: (n) => `${n} layouts`,
    intro: 'Where the name, offer and call to action go: introduction, product, service, offer and branded ending.',
  },
  {
    id: 'shape', label: 'Video shapes', items: styleItems('shape'), noun: 'video shapes',
    title: (n) => `${n} video shapes`,
    intro: 'One personalization, four shapes: 16:9, 9:16, 1:1 and 4:5.',
  },
  {
    id: 'sounds', label: 'Sound effects', kind: 'audio', items: soundClips, noun: 'sound effects', groups: SOUND_GROUPS,
    title: (n) => `${n} sound effects`,
    intro: 'Whooshes, risers and UI sounds you can mix into your video. Press play to hear each one.',
  },
];

// Count tiles that open a gallery tab (and, for some, a filtered view of it): [tab, group].
const TILE_TAB = {
  designs: ['designs'],
  captions: ['captions'],
  scenes: ['scene'],
  transitions: ['transition'],
  headlines: ['headlines'],
  logos: ['logos'],
  looks: ['looks'],
  imageStyles: ['photo'],
  layouts: ['layout'],
  shapes: ['shape'],
};

const KIND_BY_TAB = { designs: 'Design', headlines: 'Headline', logos: 'Logo reveal', captions: 'Caption look', scene: 'Scene', transition: 'Transition', looks: 'Colour look', photo: 'Photo style', layout: 'Layout', shape: 'Video shape' };
const kindOf = (look, tab) => (look.group === 'scene' ? 'Scene' : look.group === 'transition' ? 'Transition' : KIND_BY_TAB[tab] || 'Design');

const PILL_ON = 'border-cyan-300 bg-cyan-300/15 text-white';
const PILL_OFF = 'border-white/15 bg-white/[0.04] text-white/70 hover:bg-white/[0.08]';

let playing = null;
function stopSound() {
  if (playing) { playing.audio.removeEventListener('ended', playing.onEnded); playing.audio.pause(); playing.button.textContent = 'Play'; playing.button.setAttribute('aria-pressed', 'false'); playing = null; }
}

function createSoundCard(sound) {
  const card = document.createElement('article');
  card.className = 'mmx-card mmx-reveal flex items-center justify-between gap-4 rounded-2xl border border-white/10 bg-white/[0.03] p-4';
  card.setAttribute('data-look', sound.id);
  card.innerHTML = `
    <div class="min-w-0">
      <h3 class="truncate text-base font-bold text-white">${escapeHtml(sound.name)}</h3>
      <p class="mt-1 text-xs text-white/65">${escapeHtml(sound.groupLabel)} · ${escapeHtml(sound.seconds.toFixed(1))} s</p>
    </div>`;
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = 'Play';
  button.setAttribute('aria-pressed', 'false');
  button.setAttribute('aria-label', `Play ${sound.name}`);
  button.className = 'shrink-0 rounded-full border border-cyan-300 bg-cyan-300/15 px-5 py-2 text-sm font-bold text-white transition hover:bg-cyan-300/25 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70';
  button.addEventListener('click', () => {
    if (playing && playing.button === button) { stopSound(); return; }
    stopSound();
    const audio = new Audio(sound.audio);
    // Only THIS sound's own end stops it: a late 'ended' from a sound that was already replaced must not stop the new one.
    const onEnded = () => { if (playing && playing.audio === audio) stopSound(); };
    audio.addEventListener('ended', onEnded);
    playing = { audio, button, onEnded };
    button.textContent = 'Stop';
    button.setAttribute('aria-pressed', 'true');
    // A rejection of a sound that is no longer the active one (it was paused for another) must not stop the new sound.
    audio.play?.().catch(() => { if (playing && playing.audio === audio) stopSound(); });
  });
  card.appendChild(button);
  return card;
}

// A library animation: a still poster plus its category, since these are not drawn by the Personalization modal.
function fillLibraryCard(card, look) {
  const figure = document.createElement('div');
  figure.className = 'relative aspect-video w-full overflow-hidden bg-black';
  const img = document.createElement('img');
  img.src = look.poster;
  img.alt = `${look.name}, a ${look.groupLabel.toLowerCase()} animation`;
  img.loading = 'lazy';
  img.decoding = 'async';
  img.className = 'h-full w-full object-cover';
  figure.appendChild(img);
  card.appendChild(figure);

  const body = document.createElement('div');
  body.className = 'flex flex-1 flex-col p-4';
  body.innerHTML = `
    <div class="flex items-baseline justify-between gap-3">
      <h3 class="text-base font-bold text-white">${escapeHtml(look.name)}</h3>
      <span class="shrink-0 text-xs text-white/65">${escapeHtml(look.groupLabel)}</span>
    </div>
    ${look.description ? `<p class="mt-1 text-sm text-white/75">${escapeHtml(look.description)}</p>` : ''}
    <p class="mt-3 text-xs font-semibold text-cyan-300">${escapeHtml(libraryBadge(look))}</p>
  `;
  card.appendChild(body);
  return card;
}

function createLookCard(look, tab) {
  const card = document.createElement('article');
  card.className =
    'mmx-card mmx-reveal flex flex-col overflow-hidden rounded-2xl border border-white/10 bg-white/[0.03]';
  card.setAttribute('data-look', look.id);
  // These clips already ARE the design being shown. Without this the landing page's live personalization layer
  // (personalizeOverlayManager, which decorates every .mmx-card video) would draw its own PERSONALIZE tag, company
  // chip and call to action on top of them.
  card.setAttribute('data-no-personalize', '');
  if (look.library && !look.video) return fillLibraryCard(card, look);

  const frame = createMediaFrame(
    { slug: `free-style-${look.id}`, title: look.name, videoSrc: look.video, posterSrc: look.poster },
    {
      mode: 'hover',
      ratio: 16 / 9,
      className: 'w-full',
      ariaLabel: `${kindOf(look, tab)} "${look.name}" over a sample clip`,
      noPersonalize: true, // style previews, not template demos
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
    ${look.library ? `<p class="mt-3 text-xs font-semibold text-cyan-300">${escapeHtml(libraryBadge(look))}</p>` : ''}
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
      const cue = `<p class="mt-3 text-xs font-bold text-[#d9ff00]" data-tile-cue>See what\u2019s inside <span aria-hidden="true" class="inline-block transition group-hover:translate-x-1">\u2192</span></p>`;
      const target = TILE_TAB[c.id];
      // Tiles rest as plain rounded cards; the yellow outline marks only the tile that is open. The cue line is what tells a visitor to click.
      const cardLook = ' !rounded-2xl !border-transparent !bg-transparent hover:!border-white/35';
      return `<li class="rounded-2xl border border-white/10 bg-white/[0.03]">${
        target
          ? `<button type="button" data-open-tab="${target[0]}"${target[1] ? ` data-open-group="${target[1]}"` : ''} class="group block h-full w-full p-5 text-left transition hover:bg-white/[0.06] focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70 aria-pressed:!border-[#d9ff00] aria-pressed:bg-white/[0.06]${cardLook}">${body}${cue}</button>`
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
      <p class="mb-4 text-center text-sm font-semibold text-white/70">Tap a square to see everything inside.</p>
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

  const tabDef = () => TABS.find((t) => t.id === tab);

  function currentList() {
    const items = tabDef().items;
    return group !== 'all' ? items.filter((l) => l.group === group) : items;
  }

  // Nothing is outlined until the visitor opens something: the gallery shows Captions at first, but no tile is picked.
  let engaged = false;

  function openTab(next, nextGroup = 'all') {
    engaged = true;
    stopSound();
    tab = next;
    group = nextGroup;
    showAll = false;
    render();
  }

  function renderChrome() {
    // The tile that belongs to the open tab (and group) lights up, just like its pill.
    section.querySelectorAll('[data-open-tab]').forEach((el) => {
      const on = engaged && el.getAttribute('data-open-tab') === tab && (el.getAttribute('data-open-group') || 'all') === group;
      el.setAttribute('aria-pressed', String(on));
    });
    tabsHost.replaceChildren();
    TABS.forEach((t) => {
      const b = pill(`${t.label} (${t.items.length})`, tab === t.id, 'px-5 py-2 text-sm');
      b.setAttribute('role', 'tab');
      b.setAttribute('aria-selected', String(tab === t.id));
      b.setAttribute('data-tab', t.id);
      b.addEventListener('click', () => openTab(t.id));
      tabsHost.appendChild(b);
    });

    const def = tabDef();
    titleEl.textContent = def.title(def.items.length);
    introEl.textContent = def.intro;

    groupsHost.replaceChildren();
    groupsHost.hidden = !def.groups;
    if (def.groups) {
      groupsHost.setAttribute('aria-label', `${def.label} groups`);
      [['all', 'All'], ...def.groups].forEach(([g, label]) => {
        const b = pill(label, group === g, 'px-4 py-1.5 text-sm');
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
    stopSound(); // the cards (and their Stop buttons) are replaced below, so a sound still playing would have no button
    grid.replaceChildren();
    renderChrome();

    const def = tabDef();
    const list = currentList();
    // A small filtered group shows in full; a big one starts short and has a "Show all" button.
    const everything = showAll || (group !== 'all' && list.length <= GROUP_FULL_MAX);
    const shown = everything ? list : list.slice(0, INITIAL);
    const fragment = document.createDocumentFragment();
    shown.forEach((look) => fragment.appendChild(def.kind === 'audio' ? createSoundCard(look) : createLookCard(look, tab)));
    grid.appendChild(fragment);
    disposeReveal = revealOnScroll(grid.querySelectorAll('.mmx-reveal'), { stagger: 45 });

    moreHost.replaceChildren();
    if (!everything && list.length > INITIAL) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className =
        'btn-enhanced rounded-full border border-white/15 bg-white/[0.04] px-6 py-3 text-sm font-bold text-white transition hover:bg-white/[0.08] focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70';
      button.textContent = `Show all ${list.length} ${def.noun}`;
      button.addEventListener('click', () => {
        showAll = true;
        render();
      });
      moreHost.appendChild(button);
    }
  }

  section.querySelectorAll('[data-open-tab]').forEach((el) => {
    el.addEventListener('click', () => {
      openTab(el.getAttribute('data-open-tab'), el.getAttribute('data-open-group') || 'all');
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
    stopSound();
  };

  return section;
}

export default FreeStylesSection;
