// PersonalizeLiveModal.jsx
//
// "Try personalization": the visitor types their details (or pastes a website
// and we pull the brand name, logo and colour for free), then swipes through
// the demo videos and sees each one personalized live. Everything in the
// preview is client-side; the only network call is the free website lookup the
// anonymous personalization modal already uses.
//
// Behaviour contract matches DemoDetailModal: role=dialog + aria-modal, Tab
// trapped, Esc closes, focus returns to the opener, page scroll locked.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { getShowcaseSlides } from '../../data/personalizationShowcase.js';
import {
  SAMPLE_INPUTS,
  MAX_FIELD_LENGTH,
  resolveRecipe,
  sanitizeField,
} from './personalizeLiveRecipes.js';
import { fetchBrandFromUrl, normalizeWebsiteUrl } from './brandDiscovery.js';

const FOCUSABLE = 'a[href],button:not([disabled]),textarea,input,select,[tabindex]:not([tabindex="-1"])';
const STORAGE_KEY = 'sv:personalize-live:v1';
const HEX = /^#[0-9a-f]{6}$/i;

const POSITION_CLASS = {
  'top-right': 'top-3 right-3 items-end',
  'top-left': 'top-3 left-3 items-start',
  'bottom-left': 'bottom-3 left-3 items-start',
  'bottom-right': 'bottom-3 right-3 items-end',
};

function lockScroll() {
  const { body } = document;
  const sbw = window.innerWidth - document.documentElement.clientWidth;
  body.dataset.svLivePrevOverflow = body.style.overflow || '';
  body.dataset.svLivePrevPadding = body.style.paddingRight || '';
  body.style.overflow = 'hidden';
  if (sbw > 0) body.style.paddingRight = `${sbw}px`;
}

function unlockScroll() {
  const { body } = document;
  body.style.overflow = body.dataset.svLivePrevOverflow || '';
  body.style.paddingRight = body.dataset.svLivePrevPadding || '';
  delete body.dataset.svLivePrevOverflow;
  delete body.dataset.svLivePrevPadding;
}

function readDraft() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    return raw && typeof raw === 'object' ? raw : null;
  } catch {
    return null;
  }
}

function writeDraft(value) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(value));
  } catch { /* storage is a convenience only */ }
}

function prefersReducedMotion() {
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

function Field({ id, label, value, onChange, placeholder, type = 'text' }) {
  return (
    <div>
      <label htmlFor={id} className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-white/50">
        {label}
      </label>
      <input
        id={id}
        type={type}
        value={value}
        maxLength={MAX_FIELD_LENGTH}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        className="mt-1 w-full rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-sm text-white placeholder:text-white/30 focus:border-[#d9ff00] focus:outline-none"
        autoComplete="off"
      />
    </div>
  );
}

function OverlayBox({ box, accent }) {
  const tint = accent && HEX.test(accent) ? { backgroundColor: accent, color: '#0b0b0b' } : null;
  const base = 'rounded-md px-2.5 py-1.5 text-xs font-semibold shadow-lg sm:text-sm';
  const tone = tint ? '' : box.kind === 'cta' ? 'bg-[#d9ff00] text-black' : 'bg-black/70 text-white backdrop-blur';
  // Badges are short brand names: never break them mid-word.
  const wrap = box.kind === 'badge' ? 'whitespace-nowrap' : 'break-words';
  return (
    <span className={`${base} ${tone} ${wrap}`} style={tint && box.kind !== 'lower-third' ? tint : undefined}>
      {box.text}
    </span>
  );
}

export function PersonalizeLiveModal({ onClose, startSlug = '', prefill = null }) {
  const slides = useMemo(() => getShowcaseSlides(), []);
  const startIndex = Math.max(0, slides.findIndex((s) => s.demo.slug === startSlug));

  const [index, setIndex] = useState(startIndex);
  const [inputs, setInputs] = useState(() => {
    const draft = readDraft();
    return { ...SAMPLE_INPUTS, ...(draft?.inputs || {}), ...(prefill || {}) };
  });
  const [brand, setBrand] = useState(() => readDraft()?.brand || { logo: '', accent: '' });
  const [website, setWebsite] = useState(() => readDraft()?.website || '');
  const [lookup, setLookup] = useState({ status: 'idle', error: '' }); // idle | loading | error | done
  const [reduced] = useState(prefersReducedMotion);

  const panelRef = useRef(null);
  const openerRef = useRef(null);
  const abortRef = useRef(null);

  useEffect(() => {
    openerRef.current = document.activeElement;
    lockScroll();
    panelRef.current?.querySelector('input')?.focus();
    return () => {
      unlockScroll();
      abortRef.current?.abort();
      openerRef.current?.focus?.();
    };
  }, []);

  useEffect(() => { writeDraft({ inputs, brand, website }); }, [inputs, brand, website]);

  const go = useCallback((delta) => {
    setIndex((i) => (i + delta + slides.length) % slides.length);
  }, [slides.length]);

  const onKeyDown = (e) => {
    if (e.key === 'Escape') { e.stopPropagation(); onClose(); return; }
    if (e.key === 'Tab') {
      const nodes = [...panelRef.current.querySelectorAll(FOCUSABLE)].filter((n) => n.offsetParent !== null);
      if (!nodes.length) return;
      const first = nodes[0];
      const last = nodes[nodes.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  };

  const setField = (key) => (value) => setInputs((prev) => ({ ...prev, [key]: sanitizeField(value) }));

  const autoFill = async () => {
    if (!normalizeWebsiteUrl(website)) {
      setLookup({ status: 'error', error: 'Enter a website like acme.com' });
      return;
    }
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setLookup({ status: 'loading', error: '' });
    try {
      const found = await fetchBrandFromUrl(website, { signal: controller.signal });
      setInputs((prev) => ({ ...prev, company: found.company || prev.company }));
      setBrand({ logo: found.logo, accent: found.accent });
      setLookup({ status: 'done', error: '' });
    } catch (err) {
      if (err?.name === 'AbortError') return;
      setLookup({ status: 'error', error: err?.message || 'Lookup failed. You can type your details instead.' });
    }
  };

  const slide = slides[index];
  const boxes = useMemo(() => (slide ? resolveRecipe(slide.recipe, inputs) : []), [slide, inputs]);
  const grouped = useMemo(() => {
    const map = new Map();
    for (const b of boxes) map.set(b.position, [...(map.get(b.position) || []), b]);
    return [...map.entries()];
  }, [boxes]);

  const openFull = async () => {
    const { personalizeDemoAsset } = await import('./personalizeDemo.js');
    onClose();
    personalizeDemoAsset(slide.demo, { source: 'minimax', access: 'anonymous' });
  };

  if (!slide) return null;

  return createPortal(
    <div className="fixed inset-0 z-[130] flex items-center justify-center bg-black/90 p-3 sm:p-6" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="sv-live-title"
        onKeyDown={onKeyDown}
        className="flex max-h-full w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#0d0d10] text-white shadow-2xl"
      >
        <header className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-3">
          <div>
            <h2 id="sv-live-title" className="text-base font-bold sm:text-lg">See it personalized</h2>
            <p className="text-xs text-white/50">Type your details, then swipe through the demos. Free, no sign-up.</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-lg px-3 py-1.5 text-sm text-white/70 hover:bg-white/10">
            Close
          </button>
        </header>

        <div className="grid min-h-0 flex-1 gap-4 overflow-y-auto p-4 md:grid-cols-[300px_1fr]">
          <form className="space-y-3" onSubmit={(e) => e.preventDefault()}>
            <div>
              <label htmlFor="sv-live-site" className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-white/50">
                Your website (optional)
              </label>
              <div className="mt-1 flex gap-2">
                <input
                  id="sv-live-site"
                  type="text"
                  inputMode="url"
                  value={website}
                  placeholder="acme.com"
                  onChange={(e) => setWebsite(e.target.value.slice(0, 120))}
                  onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); autoFill(); } }}
                  className="min-w-0 flex-1 rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-sm text-white placeholder:text-white/30 focus:border-[#d9ff00] focus:outline-none"
                  autoComplete="off"
                />
                <button
                  type="button"
                  onClick={autoFill}
                  disabled={lookup.status === 'loading'}
                  className="shrink-0 rounded-lg border border-[#d9ff00] px-3 py-2 text-sm font-bold text-[#d9ff00] hover:bg-[#d9ff00]/10 disabled:opacity-60"
                >
                  {lookup.status === 'loading' ? 'Looking…' : 'Auto-fill'}
                </button>
              </div>
              <p className="mt-1 min-h-[1.25rem] text-xs" role="status" aria-live="polite">
                {lookup.status === 'error' && <span className="text-red-300">{lookup.error}</span>}
                {lookup.status === 'done' && <span className="text-[#d9ff00]">Pulled your brand from {website}</span>}
              </p>
            </div>

            <Field id="sv-live-first" label="First name" value={inputs.firstName} onChange={setField('firstName')} placeholder="Alex" />
            <Field id="sv-live-company" label="Company" value={inputs.company} onChange={setField('company')} placeholder="Acme Co" />
            <Field id="sv-live-title-f" label="Role" value={inputs.title} onChange={setField('title')} placeholder="Founder" />
            <Field id="sv-live-pain" label="Your offer or message" value={inputs.painPoint} onChange={setField('painPoint')} placeholder="Cut your editing time in half" />

            <div className="flex flex-wrap gap-2 pt-1">
              <button type="button" onClick={() => { setInputs({ ...SAMPLE_INPUTS }); setBrand({ logo: '', accent: '' }); }} className="rounded-lg border border-white/15 px-3 py-1.5 text-xs text-white/70 hover:bg-white/10">
                Use sample data
              </button>
              <button type="button" onClick={() => { setInputs({ firstName: '', company: '', title: '', painPoint: '' }); setBrand({ logo: '', accent: '' }); }} className="rounded-lg border border-white/15 px-3 py-1.5 text-xs text-white/70 hover:bg-white/10">
                Clear
              </button>
            </div>
          </form>

          <section aria-roledescription="carousel" aria-label="Demo videos" className="min-w-0">
            <div className="relative mx-auto flex aspect-video w-full items-center justify-center overflow-hidden rounded-xl bg-black">
              {/* Only the active slide mounts a <video>, so neighbours cost nothing. */}
              <video
                key={slide.demo.slug}
                className="h-full w-full object-contain"
                src={slide.demo.videoSrc}
                poster={slide.demo.posterSrc}
                muted
                loop
                playsInline
                autoPlay={!reduced}
                controls={reduced}
                preload="metadata"
                aria-label={slide.demo.title}
              />
              {grouped.map(([position, items]) => (
                <div key={position} className={`pointer-events-none absolute flex max-w-[60%] flex-col gap-1.5 ${POSITION_CLASS[position] || POSITION_CLASS['bottom-left']}`}>
                  {position === 'top-right' && brand.logo && (
                    <img src={brand.logo} alt="" referrerPolicy="no-referrer" className="h-8 max-w-[96px] rounded bg-white/90 object-contain p-1" />
                  )}
                  {items.map((b) => <OverlayBox key={b.id} box={b} accent={brand.accent} />)}
                </div>
              ))}
              <button type="button" onClick={() => go(-1)} aria-label="Previous demo" className="absolute left-2 top-1/2 -translate-y-1/2 rounded-full bg-black/60 px-3 py-2 text-lg hover:bg-black/80">‹</button>
              <button type="button" onClick={() => go(1)} aria-label="Next demo" className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full bg-black/60 px-3 py-2 text-lg hover:bg-black/80">›</button>
            </div>

            <div className="mt-3 flex items-center justify-between gap-3">
              <p className="min-w-0 truncate text-sm font-medium" aria-live="polite">
                {slide.demo.title}
                <span className="ml-2 text-xs text-white/40">{index + 1} / {slides.length}</span>
              </p>
              <div className="flex gap-1.5" role="group" aria-label="Choose demo">
                {slides.map((s, i) => (
                  <button
                    key={s.demo.slug}
                    type="button"
                    onClick={() => setIndex(i)}
                    aria-label={`Show demo ${i + 1}: ${s.demo.title}`}
                    aria-current={i === index ? 'true' : undefined}
                    className={`h-2.5 w-2.5 rounded-full ${i === index ? 'bg-[#d9ff00]' : 'bg-white/25 hover:bg-white/50'}`}
                  />
                ))}
              </div>
            </div>
          </section>
        </div>

        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 px-4 py-3">
          <p className="text-xs text-white/50">Preview only. The full editor adds your own footage, voice and exports.</p>
          <button type="button" onClick={openFull} className="rounded-lg border border-[#d9ff00] px-4 py-2 text-sm font-bold text-[#d9ff00] hover:bg-[#d9ff00]/10">
            Make this with my own video
          </button>
        </footer>
      </div>
    </div>,
    document.body,
  );
}

export default PersonalizeLiveModal;
