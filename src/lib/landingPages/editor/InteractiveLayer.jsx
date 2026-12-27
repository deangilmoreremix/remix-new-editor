/**
 * The interactive layer of the PUBLISHED page player (and the editor preview): timed buttons, hotspots, timed lead forms,
 * choose-your-path prompts, an end screen, chapters, a clickable transcript (TextTrack + WebVTT cues) and a playlist.
 *
 * It sits on the existing page <video> (it does not create a player): it reads the element's time, pause and end events and
 * shows whatever the pure timing helpers (interactive/cues.js) say is active at that time, so seek, replay and branch jumps
 * need no bookkeeping. Everything is a real button or link (keyboard and screen reader), cue text is rendered as text, links
 * are https only, motion respects prefers-reduced-motion, and the layout works at phone width (styles/interactive-video.css).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { createRoot } from 'react-dom/client';
import '../../../../styles/interactive-video.css';
import { activeAt, chapterAt, clampTime, captionAt, crossed, buildVtt } from '../interactive/cues.js';
import { MultiStepFormView } from './MultiStepForm.jsx';
import { QuestionView } from './QuestionView.jsx';
import { setPreviewVideo } from '../interactive/playhead.js';

/** Where the picture really is inside a letterboxed <video> (object-fit: contain), so percent hotspots sit on the picture, not the black bars. */
export function fitRect(W, H, vw, vh) {
  if (!(W > 0 && H > 0)) return { left: 0, top: 0, width: 0, height: 0 };
  if (!(vw > 0 && vh > 0)) return { left: 0, top: 0, width: W, height: H };
  const s = Math.min(W / vw, H / vh);
  const width = vw * s; const height = vh * s;
  return { left: (W - width) / 2, top: (H - height) / 2, width, height };
}

function useReducedMotion() {
  const [calm, setCalm] = useState(() => { try { return !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches; } catch { return false; } });
  useEffect(() => {
    let mq; try { mq = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)'); } catch { mq = null; }
    if (!mq) return undefined;
    const on = () => setCalm(!!mq.matches);
    mq.addEventListener?.('change', on);
    return () => mq.removeEventListener?.('change', on);
  }, []);
  return calm;
}

function useVideoState(video) {
  const [s, setS] = useState({ t: 0, duration: 0, ended: false, paused: true });
  useEffect(() => {
    if (!video) return undefined;
    const read = () => setS({ t: Number(video.currentTime) || 0, duration: Number.isFinite(video.duration) ? video.duration : 0, ended: !!video.ended, paused: !!video.paused });
    const evs = ['timeupdate', 'seeked', 'seeking', 'play', 'pause', 'ended', 'loadedmetadata', 'durationchange', 'emptied'];
    evs.forEach((e) => video.addEventListener(e, read));
    read();
    return () => evs.forEach((e) => video.removeEventListener(e, read));
  }, [video]);
  return s;
}

const play = (v) => { try { const p = v?.play?.(); if (p && typeof p.catch === 'function') p.catch(() => {}); } catch { /* autoplay blocked: the viewer presses play */ } };
const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export function InteractiveLayer({ video, cues, handlers = {}, preview = false, tokens = {}, extrasHost = null }) {
  const { t, duration, ended } = useVideoState(video);
  const calm = useReducedMotion();
  const [plIdx, setPlIdx] = useState(-1); // -1 = the page's own video; cues belong to it
  const [dialog, setDialog] = useState(null);
  const [rect, setRect] = useState({ left: 0, top: 0, width: 0, height: 0 });
  const mainSrc = useRef(null);
  const prevT = useRef(-1);
  const fired = useRef(new Set());
  const shown = useRef(new Set());
  const dialogRef = useRef(null);
  const live = plIdx < 0;

  const emit = useCallback((ev, opts) => { if (!preview) handlers.onInteraction?.(ev, opts); }, [preview, handlers]);

  useEffect(() => { if (video && mainSrc.current == null) mainSrc.current = video.getAttribute('src') || ''; }, [video]);
  useEffect(() => { if (!preview || !video) return undefined; setPreviewVideo(video); return () => setPreviewVideo(null); }, [preview, video]);

  // Hotspot box = the picture's rectangle inside the video element, kept current by a ResizeObserver.
  useEffect(() => {
    if (!video) return undefined;
    const measure = () => setRect(fitRect(video.clientWidth, video.clientHeight, video.videoWidth, video.videoHeight));
    measure();
    const ro = typeof globalThis.ResizeObserver === 'function' ? new globalThis.ResizeObserver(measure) : null;
    ro?.observe(video);
    video.addEventListener('loadedmetadata', measure);
    globalThis.addEventListener?.('resize', measure);
    return () => { ro?.disconnect(); video.removeEventListener('loadedmetadata', measure); globalThis.removeEventListener?.('resize', measure); };
  }, [video]);

  // Captions as a real TextTrack of WebVTT cues (the native CC menu lists it); the transcript below is built from the same list.
  useEffect(() => {
    if (!video || !cues.captions?.length || typeof video.addTextTrack !== 'function' || typeof globalThis.VTTCue !== 'function') return undefined;
    let track;
    try {
      track = video.addTextTrack('subtitles', 'Captions', 'en');
      cues.captions.forEach((c) => track.addCue(new globalThis.VTTCue(c.start, c.end, c.text)));
      track.mode = 'showing';
    } catch { return undefined; }
    return () => { try { track.mode = 'disabled'; Array.from(track.cues || []).forEach((c) => track.removeCue(c)); } catch { /* gone with the element */ } };
  }, [video, cues.captions]);

  // Cue shown: once per cue per visit (counter only).
  const ctas = live ? activeAt(cues.ctas, t) : [];
  const hotspots = live ? activeAt(cues.hotspots, t) : [];
  const activeKey = [...ctas.map((c) => `cta-${c.id}`), ...hotspots.map((h) => `hot-${h.id}`)].join('|');
  useEffect(() => {
    activeKey.split('|').filter(Boolean).forEach((cid) => { if (!shown.current.has(cid)) { shown.current.add(cid); emit({ kind: 'cue_shown', componentId: cid, value: t }); } });
  }, [activeKey]);

  // Timed forms and branch prompts open when the playhead crosses their start; a seek back past the start re-arms them (replay).
  useEffect(() => {
    const prev = prevT.current; prevT.current = t;
    const timed = [...(cues.forms || []).map((c) => ({ k: 'form', c })), ...(cues.questions || []).map((c) => ({ k: 'question', c })), ...(cues.branches || []).map((c) => ({ k: 'branch', c }))];
    timed.forEach(({ k, c }) => { if (t < c.start - 0.3) fired.current.delete(`${k}:${c.id}`); });
    if (preview || !live || dialog) return;
    const hit = timed.find(({ k, c }) => !fired.current.has(`${k}:${c.id}`) && crossed(c, prev, t));
    if (!hit) return;
    fired.current.add(`${hit.k}:${hit.c.id}`);
    if (hit.k === 'branch' || hit.c.pause) video?.pause?.();   // forms and questions pause unless the owner unticked Pause
    setDialog(hit);
    emit({ kind: 'cue_shown', componentId: `${hit.k}-${hit.c.id}`, value: t });
  }, [t]);

  useEffect(() => { if (dialog) dialogRef.current?.querySelector('button, input, select, textarea, a')?.focus?.({ preventScroll: true }); }, [dialog]);

  const closeDialog = (resume = true) => { setDialog(null); if (resume && video?.paused && !video.ended) play(video); };
  const seek = (to, id) => {
    if (!video) return;
    const from = video.currentTime;
    video.currentTime = clampTime(to, video.duration);
    emit({ kind: 'seek', from, to: video.currentTime }, { now: true });
    if (id) emit({ kind: 'cue_click', componentId: id }, { now: true });
    play(video);
  };
  const pick = (i) => {
    if (!video) return;
    const url = i < 0 ? mainSrc.current : cues.playlist[i]?.url;
    if (!url) return;
    setPlIdx(i); setDialog(null);
    emit({ kind: 'cue_click', componentId: i < 0 ? 'playlist-main' : `playlist-${cues.playlist[i].id}` }, { now: true });
    video.setAttribute('src', url); video.load?.(); play(video);
  };
  const replay = () => { fired.current.clear(); prevT.current = -1; if (video) { video.currentTime = 0; emit({ kind: 'seek', from: duration, to: 0 }); play(video); } };

  const onKeyDown = (e) => { if (e.key === 'Escape' && dialog) { e.stopPropagation(); closeDialog(true); } };
  const caption = captionAt(cues.captions, t);
  const chapter = live ? chapterAt(cues.chapters, t) : null;
  const end = cues.endScreen;
  const showEnd = !!end && live && ended;

  // The transcript scrolls its own box to the line being spoken (never the page), without smooth motion for reduced-motion viewers.
  const lineRef = useRef(null);
  const boxRef = useRef(null);
  useEffect(() => {
    const box = boxRef.current; const line = lineRef.current;
    if (!box || !line) return;
    const top = line.offsetTop - box.clientHeight / 2 + line.clientHeight / 2;
    if (typeof box.scrollTo === 'function') box.scrollTo({ top: Math.max(0, top), behavior: calm ? 'auto' : 'smooth' }); else box.scrollTop = Math.max(0, top);
  }, [caption?.start, calm]);

  const extras = (cues.chapters?.length || cues.captions?.length || cues.playlist?.length) ? (
    <div className="pk-iv-extras">
      {cues.chapters?.length ? (
        <nav className="pk-iv-chapters" aria-label="Chapters">
          <h3 className="pk-iv-h">Chapters</h3>
          <ol>
            {cues.chapters.map((c) => (
              <li key={c.id}>
                <button type="button" className="pk-iv-chip" aria-current={chapter?.id === c.id ? 'true' : undefined} onClick={() => { if (!live) pick(-1); seek(c.t, `chapter-${c.id}`); }}>
                  <span className="pk-iv-time">{mmss(c.t)}</span> {c.title}
                </button>
              </li>
            ))}
          </ol>
        </nav>
      ) : null}
      {cues.captions?.length ? (
        <section className="pk-iv-transcript" aria-label="Transcript">
          <h3 className="pk-iv-h">Transcript</h3>
          <div ref={boxRef} className="pk-iv-transcript-box" tabIndex={0} role="group" aria-label="Transcript lines">
            {cues.captions.map((c) => {
              const on = caption?.start === c.start && caption?.text === c.text;
              return (
                <button key={`${c.start}-${c.text}`} ref={on ? lineRef : undefined} type="button" className={`pk-iv-line${on ? ' is-on' : ''}`} aria-current={on ? 'true' : undefined} onClick={() => { if (!live) pick(-1); seek(c.start, 'transcript'); }}>
                  <span className="pk-iv-time">{mmss(c.start)}</span> {c.text}
                </button>
              );
            })}
          </div>
        </section>
      ) : null}
      {cues.playlist?.length ? (
        <section className="pk-iv-playlist" aria-label="More videos">
          <h3 className="pk-iv-h">More videos</h3>
          <ul>
            <li><button type="button" className="pk-iv-chip" aria-current={live ? 'true' : undefined} onClick={() => pick(-1)}>This video</button></li>
            {cues.playlist.map((p, i) => <li key={p.id}><button type="button" className="pk-iv-chip" aria-current={plIdx === i ? 'true' : undefined} onClick={() => pick(i)}>{p.title}</button></li>)}
          </ul>
        </section>
      ) : null}
    </div>
  ) : null;

  return (
    <>
      <div className={`pk-iv-layer${calm ? ' pk-iv--calm' : ''}`} onKeyDown={onKeyDown} data-testid="iv-layer">
        {hotspots.length ? (
          <div className="pk-iv-hotspots" style={{ left: rect.left, top: rect.top, width: rect.width, height: rect.height }}>
            {hotspots.map((h) => (
              <a key={h.id} className="pk-iv-hot" href={h.url} target="_blank" rel="noopener noreferrer" aria-label={h.label} data-hotspot={h.id}
                style={{ left: `${h.x}%`, top: `${h.y}%`, width: `${h.w}%`, height: `${h.h}%` }}
                onClick={() => emit({ kind: 'cue_click', componentId: `hot-${h.id}`, value: t }, { now: true })}>
                <span className="pk-iv-hot-label">{h.label}</span>
              </a>
            ))}
          </div>
        ) : null}
        {ctas.length ? (
          <div className="pk-iv-ctas" role="region" aria-label="Offers">
            {ctas.map((c) => (
              <a key={c.id} className={`pk-btn pk-btn--${c.style} pk-iv-cta`} href={c.url} target="_blank" rel="noopener noreferrer" data-cta={c.id}
                onClick={() => { emit({ kind: 'cue_click', componentId: `cta-${c.id}`, value: t }, { now: true }); handlers.onCta?.(); }}>{c.label}</a>
            ))}
          </div>
        ) : null}
        {dialog ? (
          <div className="pk-iv-dialog" ref={dialogRef} role="dialog" aria-modal="true" aria-label={dialog.k === 'form' ? (dialog.c.form.title || 'Form') : dialog.k === 'question' ? dialog.c.label : dialog.c.prompt}>
            {dialog.k === 'branch' ? (
              <div className="pk-iv-panel">
                <h3 className="pk-iv-h">{dialog.c.prompt}</h3>
                <div className="pk-iv-choices">
                  {dialog.c.choices.map((ch, i) => (
                    <button key={i} type="button" className="pk-btn pk-btn--primary" onClick={() => { const to = ch.to; setDialog(null); seek(to, `branch-${dialog.c.id}`); }}>{ch.label}</button>
                  ))}
                </div>
                <button type="button" className="pk-iv-skip" onClick={() => closeDialog(true)}>Keep watching</button>
              </div>
            ) : dialog.k === 'question' ? (
              <div className="pk-iv-panel">
                <QuestionView cue={dialog.c} preview={preview} onClose={() => closeDialog(true)}
                  onSubmit={(fields) => handlers.onLead?.(fields, { kind: 'lead-form' }) ?? { error: 'Your answer could not be sent.' }} />
              </div>
            ) : (
              <div className="pk-iv-panel">
                <MultiStepFormView
                  def={dialog.c.form} tokens={tokens} closeLabel="Skip" onClose={() => closeDialog(true)}
                  onSubmit={(answers) => handlers.onLead?.(answers, { kind: 'lead-form' }) ?? { error: 'Form is not available' }}
                  onStart={() => handlers.onFormStart?.()}
                  onStep={(n) => emit({ kind: 'cue_shown', componentId: `form-${dialog.c.id}-s${n}`, value: n })} />
              </div>
            )}
          </div>
        ) : null}
        {showEnd ? (
          <div className="pk-iv-end" role="region" aria-label="End of video">
            <div className="pk-iv-panel">
              {end.title ? <h3 className="pk-iv-h">{end.title}</h3> : null}
              {end.text ? <p>{end.text}</p> : null}
              <div className="pk-iv-choices">
                {end.ctaUrl ? <a className="pk-btn pk-btn--primary" href={end.ctaUrl} target="_blank" rel="noopener noreferrer" onClick={() => { emit({ kind: 'cue_click', componentId: 'end-cta' }, { now: true }); handlers.onCta?.(); }}>{end.ctaLabel}</a> : null}
                <button type="button" className="pk-btn pk-btn--secondary" onClick={replay}>{end.replayLabel}</button>
              </div>
            </div>
          </div>
        ) : null}
      </div>
      {extras ? (extrasHost ? createPortal(extras, extrasHost) : extras) : null}
    </>
  );
}

export { buildVtt };

/**
 * Classic (non-editor) pages: mount the layer over the page's own <video> frame. `frame` is the video's wrapper; the chapter /
 * transcript / playlist block goes after `after`. Returns { destroy }.
 */
export function mountInteractiveOverlay({ frame, after, video, interactive, handlers = {}, preview = false, tokens = {} }) {
  const doc = frame.ownerDocument;
  const host = doc.createElement('div'); host.className = 'pk-iv-host'; frame.appendChild(host);
  const extrasHost = doc.createElement('div'); extrasHost.className = 'pk-iv-extras-host';
  (after?.parentNode || frame.parentNode)?.insertBefore(extrasHost, (after || frame).nextSibling);
  const root = createRoot(host);
  root.render(<InteractiveLayer video={video} cues={interactive} handlers={handlers} preview={preview} tokens={tokens} extrasHost={extrasHost} />);
  return { destroy: () => { root.unmount(); host.remove(); extrasHost.remove(); } };
}
