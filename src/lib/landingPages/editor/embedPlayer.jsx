/**
 * The embedded-video face of the page's video player (VP-007): YouTube, Vimeo and Wistia inside the same player slot.
 *
 *   facade     the picture and a play button. NOTHING from the provider is requested until the visitor presses it (no script, no
 *              frame, no cookie); only the picture itself may come from the provider's picture host (YouTube).
 *   loading    the provider's own player is being started (a provider script and a frame from an allow-listed origin).
 *   ready      the provider's player is shown; its play, pause, end and time events are handed up to the page.
 *   failed     refused (video owner, privacy, domain rule), blocked or slow (8 seconds): "This video can't be played here", a link to
 *              the video and where it came from. Never retried in a loop.
 *
 * The owner of the page controls it through `ctlRef`: { start, play, pause, seek, ready }. Calls made before the player is ready are
 * remembered and applied when it is.
 */
import { useEffect, useRef, useState } from 'react';
import { EMBED_LABEL, canonicalEmbedUrl } from '../enhance/embedProviders.js';
import { createEmbedPlayer } from './embedAdapters.js';

export const EMBED_TIMEOUT_MS = 8000;

const hostOf = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };

export function EmbedFallback({ embed, meta, label }) {
  const name = EMBED_LABEL[embed.provider] || 'the video site';
  const sourceHost = hostOf(meta?.sourcePage);
  return (
    <div className="pk-embed-error" role="alert" data-embed-error>
      <p className="pk-embed-error-title">This video can&apos;t be played here.</p>
      <a className="pk-btn pk-btn--secondary pk-embed-error-link" href={canonicalEmbedUrl(embed)} target="_blank" rel="noopener noreferrer">Watch it on {name}</a>
      <p className="pk-embed-source" data-embed-source>
        Source: {name}{label ? `, “${label}”` : ''}
        {meta?.sourcePage ? <> · <a href={meta.sourcePage} target="_blank" rel="noopener noreferrer">{sourceHost || 'source page'}</a></> : null}
      </p>
    </div>
  );
}

/**
 * @param {{ embed:{provider:string,id:string,hash?:string}, meta?:{title?:string,sourcePage?:string,thumbnail?:string}, poster?:string, label?:string,
 *   startAt?:number, ctlRef:{current:any}, events?:object, onFail?:(why:string)=>void, timeoutMs?:number, create?:typeof createEmbedPlayer }} props
 */
export function EmbedFrame({ embed, meta = {}, poster = '', label = '', startAt = 0, ctlRef, events = {}, onFail, timeoutMs = EMBED_TIMEOUT_MS, create = createEmbedPlayer }) {
  const stage = useRef(null);
  const [phase, setPhase] = useState('facade');
  const [posterFailed, setPosterFailed] = useState(false);   // the poster's host is unreachable or blocked: the facade stays usable without a broken-picture icon
  const cb = useRef({ events, onFail }); cb.current = { events, onFail };
  const run = useRef({ handle: null, started: false, failed: false, dead: false, wantPlay: false, seekTo: null, timer: null });

  const fail = (why) => {
    const R = run.current;
    if (R.failed || R.dead) return;
    R.failed = true; clearTimeout(R.timer);
    try { R.handle?.destroy(); } catch { /* gone */ }
    R.handle = null;
    if (stage.current) stage.current.textContent = '';
    setPhase('failed');
    cb.current.onFail?.(why);
  };

  const start = () => {
    const R = run.current;
    if (R.started || R.failed || R.dead || !stage.current) return;
    R.started = true;
    setPhase('loading');
    R.timer = setTimeout(() => fail('timeout'), timeoutMs);
    const proxy = (name) => (...a) => { if (!R.dead && !R.failed) cb.current.events?.[name]?.(...a); };
    create({
      embed, container: stage.current, startAt, title: label || meta.title || 'Video',
      events: { onReady() {}, onPlay: proxy('onPlay'), onPause: proxy('onPause'), onEnded: proxy('onEnded'), onTime: proxy('onTime'), onError: (why) => fail(String(why || 'error')) },
    }).then((h) => {
      if (R.dead || R.failed) { try { h.destroy(); } catch { /* gone */ } return; }
      clearTimeout(R.timer); R.handle = h; setPhase('ready');
      if (R.seekTo !== null) { h.seek(R.seekTo); R.seekTo = null; }
      if (R.wantPlay) h.play();
    }).catch((e) => fail(String(e?.message || 'error')));
  };

  const press = () => { run.current.wantPlay = true; start(); };   // pressing the picture plays: the visitor asked for it

  useEffect(() => {
    const R = run.current;
    ctlRef.current = {
      start,
      get ready() { return !!R.handle; },
      play() { if (!R.started) { R.wantPlay = true; start(); } else if (R.handle) R.handle.play(); else R.wantPlay = true; },
      pause() { R.wantPlay = false; R.handle?.pause(); },
      seek(t) { if (R.handle) R.handle.seek(t); else R.seekTo = Number(t) || 0; },
    };
    return () => { ctlRef.current = null; };
  });   // re-bound every render so the controls always see the current `start`

  useEffect(() => () => {
    const R = run.current;
    R.dead = true; clearTimeout(R.timer);
    try { R.handle?.destroy(); } catch { /* gone */ }
  }, []);

  const name = EMBED_LABEL[embed.provider] || 'Video';
  const shown = label || meta.title || '';
  return (
    <div className="pk-embed" data-embed={embed.provider} data-embed-id={embed.id} data-embed-state={phase}>
      <div ref={stage} className="pk-embed-stage" style={{ visibility: phase === 'ready' ? 'visible' : 'hidden' }} />
      {phase === 'facade' || phase === 'loading' ? (
        <button type="button" className="pk-embed-facade" onClick={press} disabled={phase === 'loading'} aria-busy={phase === 'loading'} aria-label={`Play video${shown ? `: ${shown}` : ''}`}>
          {poster && !posterFailed ? <img src={poster} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setPosterFailed(true)} ref={(el) => { if (el && el.complete && el.naturalWidth === 0) setPosterFailed(true); }} /> : null}
          <span className="pk-video-play" aria-hidden="true" />
          <span className="pk-embed-badge">{name}</span>
          {phase === 'loading' ? <span className="pk-embed-loading" role="status">Loading video…</span> : null}
        </button>
      ) : null}
      {phase === 'failed' ? <EmbedFallback embed={embed} meta={meta} label={shown} /> : null}
    </div>
  );
}
