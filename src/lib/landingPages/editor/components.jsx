/**
 * Responsive building blocks for editable landing pages. Everything user-written is rendered as React text
 * (escaped), links/images go through safeUrl/safeImageUrl, and the video / lead form keep the same tracking
 * events and token rules as the classic renderer.
 */
import { parseChoices } from './choicesField.jsx';
import { normalizeOptions, fieldRequired, personalizePage, hasTracking, gateSeen, markGateSeen, PointerHint } from './formOptions.jsx';
import { PixelLoader } from './optinForm.jsx';
import { imageLook } from './imageLook.js';
import { PlayerControls } from './PlayerControls.jsx';
import { parseQualities, applyRate, pipAvailable, togglePip } from './playerControls.js';
import { tokenAnswers, leadKindFor } from '../leadPipeline.js';
import { outreachPlayerSrc } from '../../outreach/landingPage.js';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { fillTokens, splitAccent, prefillFor, safeUrl, safeImageUrl } from '../templates.js';
import { usePage, useThanks, useAfterSubmit, useViewer, useInteractive } from './context.js';
import { InteractiveLayer } from './InteractiveLayer.jsx';
import { MultiStepFormView } from './MultiStepForm.jsx';
import { leadErrorText } from '../leadErrors.js';
import { buttonHref } from './ctaKindPicker.js';
import { buildCta } from '../enhance/ctaKinds.js';
import { responsiveImage } from '../enhance/performance.js';
import { HONEYPOT_STYLE } from './leadGuards.js';
import { resolveAfterSubmit, scheduleRedirect, linkTarget, EDITOR_AFTER_ACTIONS } from '../afterSubmit.js';
import { matchAfterRule } from '../enhance/sales.js';
import { normalizeFields, validateAnswers, stepsOf, profileFields, QUALIFICATION_PRESETS, withQualification } from '../enhance/formRules.js';
import { ICON_PATHS } from '../siteIcons.js';
import { attachHls, isHlsUrl } from './hlsSource.js';
import { parseEmbed, readEmbedMeta, providerThumbnail, EMBED_LABEL } from '../enhance/embedProviders.js';
import { EmbedFrame } from './embedPlayer.jsx';
import { createPlayIntent } from '../enhance/playIntent.js';
import { newProgress, resetProgress, stepProgress, completionCredited } from '../enhance/watchProgress.js';

/** {{sender}} and {{brand}}: the sender's own business name from the page's public settings (never the private business profile). */
const ownTokens = (page) => {
  const c = page?.config && typeof page.config === 'object' ? page.config : {};
  const out = {};
  const sender = String(c.sender?.name || '').trim(); const brand = String(c.brand?.name || '').trim();
  if (sender) out.sender = sender; else if (brand) out.sender = brand;
  if (brand) out.brand = brand;
  return out;
};

export function useTokens() {
  const { tokens, page } = usePage();
  // Page-owned tokens always win over a prospect's values, so a prospect can never speak as the sender.
  const own = { ...tokens, sender: '', brand: '', ...ownTokens(page), duration: '' };
  return (s) => fillTokens(String(s ?? ''), own);
}

/** Text with [[accent]] markers: the marked words get the accent style. */
export function AccentText({ text, as: Tag = 'span', className }) {
  const t = useTokens();
  const parts = splitAccent(String(text || ''));
  return (
    <Tag className={className}>
      {parts.map((p, i) => {
        const v = t(p.text);
        if (!v) return null;
        return p.accent ? <span key={i} className="pk-accent">{v}</span> : <span key={i}>{v}</span>;
      })}
    </Tag>
  );
}

const IMAGE_PATH = /\.(png|jpe?g|webp|gif|avif|svg)$/i;
const pathOf = (u) => String(u || '').split(/[?#]/)[0];
const httpsMedia = (v) => (/^https:\/\/[^\s"'<>()\\]+$/i.test(String(v || '').trim()) ? String(v).trim() : '');
/** A page "video" that is really a picture (an image-only page keeps its image there) is not played. */
export const isPlayableVideo = (u) => !!httpsMedia(u) && !IMAGE_PATH.test(pathOf(u));

/**
 * The video slot. Always shows a round play button over the picture so people know a video goes here:
 *   - a video exists (slotVideo, else the page's video): the picture is its poster; the button starts it
 *   - no video yet: the design's mock picture (or a neutral mock) + play button + "Your video goes here" in the editor
 *   - only a picture (slotImage, or an image-only page): shown as a still, no play button
 * The user's own picture (slotImage, then the page poster) beats the design's picture. `bakedPlay` says the design's
 * picture already draws a play button, so the overlay is only added over the user's own pictures.
 */
/** The contact's own cover (an https image) rides on the player link as posterUrl, so the personal player shows it until playback starts. */
export function withPlayerPoster(src, image) {
  if (!image || !/^https:\/\//i.test(image)) return src;
  try {
    const u = new URL(src, globalThis.location?.origin || 'https://invalid.local');
    u.searchParams.set('posterUrl', image);
    return /^https?:/i.test(src) ? u.toString() : `${u.pathname}${u.search}`;
  } catch { return src; }
}

export function VideoPlayer({ poster = '', slotImage = '', slotVideo = '', bakedPlay = '' }) {
  const { page, handlers, preview, tokens, playerSearch, playerParams } = usePage();
  const viewer = useViewer();
  const t = useTokens();
  const cues = useInteractive(); // interactive-video cues (null on every page that has none: the player below is then unchanged)
  const [videoEl, setVideoEl] = useState(null);
  const [extrasHost, setExtrasHost] = useState(null);
  // A personal link can carry the contact's own video / picture ({{video}}, {{image}}): they beat the slot and the page's.
  const contactVideo = isPlayableVideo(tokens?.video) ? httpsMedia(tokens.video) : '';
  const contactImage = safeImageUrl(tokens?.image) || '';
  const ownThumb = !!slotImage && !!page?.variantPoster && page.variantPoster === slotImage;
  const fired = useRef(new Set());
  const ref = useRef(null);
  const [started, setStarted] = useState(false);
  // Subtitles are fetched with CORS here and played from a same-origin copy. The video itself is never put in CORS mode, so videos on any https host keep playing.
  const subtitlesUrl = safeUrl(viewer.subtitles);
  const subtitlesLink = subtitlesUrl && /^https:/i.test(subtitlesUrl) ? subtitlesUrl : '';
  const [subtitles, setSubtitles] = useState('');
  useEffect(() => {
    if (!subtitlesLink || typeof fetch !== 'function') { setSubtitles(''); return undefined; }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);   // a slow or unreachable captions host does not hold the request open
    let live = true; let made = '';
    fetch(subtitlesLink, { mode: 'cors', signal: controller.signal })
      .then((r) => (r.ok ? r.blob() : Promise.reject(new Error('subtitles'))))
      .then((b) => { if (!live) return; made = URL.createObjectURL(new Blob([b], { type: 'text/vtt' })); setSubtitles(made); })
      .catch(() => { if (live) setSubtitles(''); });
    return () => { live = false; clearTimeout(timer); controller.abort(); if (made) URL.revokeObjectURL(made); };
  }, [subtitlesLink]);
  useEffect(() => { if (cues) setVideoEl(ref.current || null); });
  // Each coarse event (play, 25/50/75, complete) is sent once per VISIT, not once per page load: the kinds are kept in sessionStorage next to
  // the visit id, so a reload, or a second player on the page, does not send them again (the numbers count visits that reached a step).
  const sessKey = `vp-f-${page?.id || ''}`;
  const savedKinds = () => { try { const v = JSON.parse(globalThis.sessionStorage?.getItem(sessKey) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; } };
  const hasFired = (kind) => fired.current.has(kind) || (!preview && savedKinds().includes(kind));
  const once = (kind, fn) => {
    if (preview || hasFired(kind)) return;
    fired.current.add(kind);
    try { globalThis.sessionStorage?.setItem(sessKey, JSON.stringify([...new Set([...savedKinds(), kind])].slice(0, 12))); } catch { /* private mode: once per page load */ }
    fn?.(kind);
  };
  // A milestone counts only for playback that walked over it (a seek, a hidden tab or an unknown length credits nothing).
  const progress = useRef(newProgress());
  // An autoplayed (muted) video records nothing until the visitor interacts with it (playIntent.js).
  const intent = useRef(null); if (!intent.current) intent.current = createPlayIntent({ autoplay: false });
  const tabHidden = () => typeof document !== 'undefined' && document.visibilityState === 'hidden';
  // Published pages play https videos only; the editor and previews also play a just-picked local file (blob:),
  // which "Save as my page" uploads before the page is stored.
  const blobPreview = preview && /^blob:/i.test(String(page?.video_url || '')) ? String(page.video_url) : '';
  const pageVideo = isPlayableVideo(page?.video_url) ? page.video_url : blobPreview;
  // "Still only" shows the picture and never plays the video, even when the page has one.
  const stillOnly = viewer.type === 'still';
  const baseSrc = stillOnly ? '' : contactVideo || (isPlayableVideo(slotVideo) ? httpsMedia(slotVideo) : '') || pageVideo;
  // VP-068 quality: extra versions of this video the owner listed ("720p | https://..."). The page's own video is the first choice.
  const levels = useMemo(() => parseQualities(viewer.qualities, (u) => isPlayableVideo(u)), [viewer.qualities]);
  const [quality, setQuality] = useState(0);
  const [rate, setRate] = useState(1);
  const [pip, setPip] = useState(false);
  const resume = useRef(null);
  const src = levels.length && levels[quality]?.url && baseSrc ? httpsMedia(levels[quality].url) : baseSrc;
  // An HLS (.m3u8) playlist is attached with hls.js where the browser cannot play it itself (Safari does, natively).
  const hlsOn = isHlsUrl(src);
  // A YouTube, Vimeo or Wistia address plays in the provider's own player after the visitor presses play (nothing is requested before that).
  const embed = useMemo(() => { const e = hlsOn ? null : parseEmbed(src); return e && e.https ? e : null; }, [src, hlsOn]);
  const embedMeta = useMemo(() => (embed ? readEmbedMeta(src) : null), [embed, src]);
  const embedCtl = useRef(null);
  const embedDur = useRef(0);
  const [hlsError, setHlsError] = useState('');
  useEffect(() => {
    if (!hlsOn || !ref.current) return undefined;
    let live = true; let handle = null; setHlsError('');
    attachHls(ref.current, src, { onError: (m) => { if (live) setHlsError(m); } }).then((h) => { if (live) handle = h; else h.destroy(); });
    return () => { live = false; handle?.destroy(); };
  }, [hlsOn, src]);
  // The chosen speed stays through a quality switch; a switch keeps the place and whether it was playing.
  useEffect(() => {
    const v = ref.current;
    if (!v) return undefined;
    const back = resume.current; resume.current = null;
    applyRate(v, rate);
    if (!back) return undefined;
    const on = () => { try { v.currentTime = back.t; } catch { /* not seekable yet */ } applyRate(v, rate); if (back.playing) void v.play?.(); };
    v.addEventListener('loadedmetadata', on, { once: true });
    return () => v.removeEventListener('loadedmetadata', on);
  }, [src]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setPip(!!src && pipAvailable(globalThis.document, ref.current)); }, [src, started]);
  // A Video Outreach campaign plays its personal player (each contact's greeting) here.
  const outreachSrc = preview || viewer.type === 'still' ? null : outreachPlayerSrc(page?.video_url, playerSearch, undefined, playerParams || {});   // "still only" never plays a video, personal player included
  if (outreachSrc) {
    return (
      <div className="pk-video">
        <iframe className="pk-video-frame" src={withPlayerPoster(outreachSrc, contactImage)} title={page?.title || 'Video'} allow="autoplay; fullscreen; clipboard-write" allowFullScreen />
      </div>
    );
  }
  const pageImage = !pageVideo && httpsMedia(page?.video_url) && IMAGE_PATH.test(pathOf(page.video_url)) ? httpsMedia(page.video_url) : '';
  // A picture can carry a token ({{custom3}}), so every contact's personal link shows their own picture.
  // An animated cover (a GIF made in the thumbnail designer) moves over the picture until the video is played. A contact's own
  // picture beats it, so a personal link never shows another person's cover. With "reduce motion" the browser's still first frame is used.
  const coverUrl = contactImage || ownThumb ? '' : safeImageUrl(viewer.cover) || '';
  const reduceMotion = typeof globalThis.matchMedia === 'function' && globalThis.matchMedia('(prefers-reduced-motion: reduce)').matches;
  // A thumbnail made or uploaded for this prospect (page.variantPoster, set from their saved page) is the owner's explicit choice and beats the contact's general picture token.
  const userImage = (ownThumb && safeImageUrl(slotImage)) || contactImage || safeImageUrl(t(slotImage)) || pageImage || coverUrl;
  const designPoster = safeImageUrl(poster) || (/^\/landing-art\/[a-z0-9/_-]+\.(webp|png|jpe?g)$/i.test(poster) ? poster : '');
  // An embed's own picture (found with the video, else YouTube's) beats the design's stock picture, never the owner's own.
  const embedPicture = embed ? safeImageUrl(embedMeta?.thumbnail) || providerThumbnail(embed) || '' : '';
  const posterUrl = userImage || safeImageUrl(page?.poster_url) || embedPicture || designPoster;
  const ownPicture = !!(userImage || safeImageUrl(page?.poster_url) || embedPicture);
  const still = !src && (!!userImage || (stillOnly && !!posterUrl));
  const baked = bakedPlay === true || bakedPlay === 'yes';
  const showPlay = !started && !still && !embed && (!baked || ownPicture);
  const mock = !src && !userImage && !still;
  const autoplay = viewer.autoplay === 'yes' && !preview && !!src;
  if (intent.current.auto !== (autoplay && !embed)) intent.current = createPlayIntent({ autoplay: autoplay && !embed });   // an embedded video never autoplays (its picture must be pressed)
  const gated = () => intent.current.gated();
  const aspect = ['16 / 9', '4 / 3', '1 / 1', '9 / 16'].includes(viewer.aspect) ? viewer.aspect : '';
  // Trim, start frame, subtitles, a button at a moment, and text on the video.
  const secs = (v) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? Math.min(n, 86400) : 0; };
  const startAt = secs(viewer.start);
  const endAt = secs(viewer.end) > startAt ? secs(viewer.end) : 0;
  const frameAt = !ownPicture && !designPoster ? secs(viewer.posterAt) : 0;   // no picture: show this frame of the video
  // A chosen start frame is a start-only fragment (an end before it would make the range invalid); the stop time is enforced while playing.
  const fragment = src && (startAt || endAt || frameAt) ? (frameAt ? `#t=${frameAt}` : `#t=${startAt}${endAt ? `,${endAt}` : ''}`) : '';
  const ctaAt = secs(viewer.ctaAt);
  const ctaOn = ctaAt > 0 && !!t(viewer.ctaLabel) && !!(safeUrl(viewer.ctaUrl) || anchor(viewer.ctaUrl));
  const [ctaShown, setCtaShown] = useState(false);
  const overlay = viewer.overlay ? t(viewer.overlay) : '';
  // Before the first play the video may sit on the chosen frame: playback starts at the start time (0 included). After it reached the stop time, playing again starts over.
  const seekToStart = (v) => {
    if ((!started && frameAt) || v.currentTime < startAt) v.currentTime = startAt;   // every play stays inside the range, replays and seeks before the start too
    if (endAt && v.currentTime >= endAt - 0.05) v.currentTime = startAt;
  };
  const play = () => { engage(); if (embed) { embedCtl.current?.start?.(); return; } const v = ref.current; if (v && src) { seekToStart(v); void v.play?.(); } };
  // The page's video is also tracked as a published video (plays, watch time, retention), so report the player's state as it changes.
  const report = (e) => { const v = e.currentTarget; if (!preview && !gated()) handlers.onPlayerChange?.({ playing: !v.paused && !v.ended, time: v.currentTime, duration: v.duration }); };
  // The visitor's first press, key, volume or fullscreen change on an autoplayed video ends the wait: the play that is already running counts now.
  const engage = () => {
    if (preview || !intent.current.engage()) return;
    resetProgress(progress.current);
    const v = ref.current;
    if (v && !v.paused && !v.ended) { once('play', () => handlers.onPlay?.()); handlers.onPlayerChange?.({ playing: true, time: v.currentTime, duration: v.duration }); }
  };
  // The provider's play / time / end events become the same events the native player sends.
  const prov = embed ? { provider: embed.provider } : undefined;   // the player events also say which provider they came from
  // Watch segments of an embedded video (from / to, in seconds) and jumps, reported like the native player's progress.
  const r1 = (n) => Math.round(n * 10) / 10;
  const embedTime = useRef(0);
  const embedWatch = useRef(null);
  const embedSeeked = useRef(false);
  // A different video (another prospect's link opened without a reload, a changed slot) is a fresh player: nothing of the previous one stays
  // (started, the once-per-video analytics marks, an earlier error or embed start check).
  const lastSrc = useRef(src);
  useEffect(() => {
    if (lastSrc.current === src) return;
    lastSrc.current = src;
    setStarted(false); setHlsError(''); setCtaShown(false);
    intent.current.reset(); fired.current = new Set(); progress.current = newProgress(); embedSeeked.current = false; embedTime.current = 0; embedWatch.current = null;
  }, [src]);   // eslint-disable-line react-hooks/exhaustive-deps
  const fire = (kind, detail) => { if (!preview) handlers.onInteraction?.(kind, detail); };
  const closeEmbedWatch = () => {
    const w = embedWatch.current; embedWatch.current = null;
    if (w && embed && w.last - w.from >= 1) fire('embed_watch', { from: r1(w.from), to: r1(w.last), provider: embed.provider });
  };
  const closeEmbedWatchRef = useRef(closeEmbedWatch); closeEmbedWatchRef.current = closeEmbedWatch;
  useEffect(() => {
    if (!embed || typeof document === 'undefined') return undefined;
    const flush = () => closeEmbedWatchRef.current();
    const onHide = () => { if (document.visibilityState === 'hidden') flush(); };
    document.addEventListener('visibilitychange', onHide, true); window.addEventListener('pagehide', flush, true);
    return () => { document.removeEventListener('visibilitychange', onHide, true); window.removeEventListener('pagehide', flush, true); flush(); };
  }, [embed?.key]);   // eslint-disable-line react-hooks/exhaustive-deps
  const embedEvents = embed ? {
    onPlay: () => {
      setStarted(true);
      once('play', () => handlers.onPlay?.(prov));
      embedWatch.current = { from: embedTime.current, last: embedTime.current };
    },
    onPause: () => closeEmbedWatch(),
    onEnded: () => {
      closeEmbedWatch();
      if (ctaOn) setCtaShown(true);
      if (completionCredited(hasFired, embedDur.current > 0)) once('complete', () => handlers.onComplete?.(prov));
    },
    onTime: (cur, duration) => {
      embedTime.current = cur; if (duration) embedDur.current = duration;
      if (!embedSeeked.current) { embedSeeked.current = true; if (startAt && cur < startAt - 0.5) { embedCtl.current?.seek(startAt); return; } }   // plays inside its start/stop range
      if (ctaOn && cur >= ctaAt) setCtaShown(true);
      const end = duration > 0 ? Math.min(endAt || duration, duration) : endAt;
      stepProgress(progress.current, cur, startAt, end, { hidden: tabHidden() }).forEach((k) => once(k, () => handlers.onProgress?.(k, prov)));
      if (endAt && cur >= endAt) { embedCtl.current?.pause(); closeEmbedWatch(); if (completionCredited(hasFired, end > startAt)) once('complete', () => handlers.onComplete?.(prov)); return; }
      const w = embedWatch.current;
      if (!w) embedWatch.current = { from: cur, last: cur };
      else if (cur < w.last || cur - w.last > 2.5) { closeEmbedWatch(); embedWatch.current = { from: cur, last: cur }; fire('embed_seek', { from: r1(w.last), to: r1(cur), provider: embed.provider }); }
      else { w.last = cur; if (w.last - w.from >= 15) { closeEmbedWatch(); embedWatch.current = { from: cur, last: cur }; } }
    },
  } : undefined;
  const body = (
    <div onPointerDownCapture={engage} onKeyDownCapture={engage} onTouchStartCapture={engage} className={`pk-video${mock ? ' pk-video--mock' : ''}${still ? ' pk-video--still' : ''}${embed ? ' pk-video--embed' : ''}`} data-video-kind={embed ? 'embed' : undefined}>
      {embed ? <EmbedFrame key={embed.key} embed={embed} meta={embedMeta || {}} poster={posterUrl} label={embedMeta?.title || page?.title || ''} startAt={startAt} ctlRef={embedCtl} events={embedEvents} /> : <video
        key={src || 'no-video'}
        ref={ref}
        controls={!!src && viewer.controls !== 'no'}
        {...(autoplay ? { autoPlay: true, muted: true } : {})}
        loop={viewer.loop === 'yes' && !startAt}   // with a start time, looping is done by hand so every round starts there
        style={aspect ? { aspectRatio: aspect } : undefined}
        playsInline
        preload="metadata"
        src={src && !hlsOn ? `${src}${fragment}` : undefined}
        poster={posterUrl || undefined}
        aria-label={viewer.alt ? t(viewer.alt) : still || mock ? (page?.title ? `Picture for ${page.title}` : 'Video placeholder') : (page?.title || 'Video')}
        onError={() => setHlsError((m) => m || 'This video could not be played.')}
        onPlay={(e) => { seekToStart(e.currentTarget); setStarted(true); if (gated()) return; once('play', () => handlers.onPlay?.()); report(e); }}
        onPause={report}
        onTimeUpdate={(e) => {
          const v = e.currentTarget;
          report(e);
          if (!started) return;   // a start-frame seek before play is not watching: no progress, no timed button
          if (ctaOn && v.currentTime >= ctaAt) setCtaShown(true);
          if (gated() && !(endAt && v.currentTime >= endAt)) { resetProgress(progress.current); return; }   // autoplayed and not touched yet: nothing is recorded
          // Progress (25/50/75%) counts over the part that plays: from the start time to the stop time (or the end).
          const known = !!v.duration && Number.isFinite(v.duration);
          const end = known ? Math.min(endAt || v.duration, v.duration) : endAt;   // a stop time past the video's real end counts to the real end
          stepProgress(progress.current, v.currentTime, startAt, end, { hidden: tabHidden() }).forEach((k) => once(k, handlers.onProgress));
          if (endAt && v.currentTime >= endAt) { v.pause(); if (!gated() && completionCredited(hasFired, end > startAt)) once('complete', () => handlers.onComplete?.()); if (viewer.loop === 'yes') { v.currentTime = startAt; void v.play?.(); } return; }
        }}
        onSeeking={() => resetProgress(progress.current)}
        onVolumeChange={(e) => { if (!e.currentTarget.muted && e.currentTarget.volume > 0) engage(); }}   // sound turned on
        onEnded={(e) => { report(e); if (ctaOn) setCtaShown(true); const len = e.currentTarget.duration; if (!gated() && completionCredited(hasFired, !!len && Number.isFinite(len))) once('complete', () => handlers.onComplete?.()); if (viewer.loop === 'yes' && startAt) { e.currentTarget.currentTime = startAt; void e.currentTarget.play?.(); } }}
      >
        {subtitles ? <track kind="subtitles" src={subtitles} srcLang="en" label="Captions" default /> : null}
      </video>}
      {coverUrl && !reduceMotion && !started ? <img className="pk-video-cover" src={coverUrl} alt={viewer.alt ? t(viewer.alt) : page?.title ? `Preview of ${page.title}` : 'Video preview'} decoding="async" onClick={src ? play : undefined} /> : null}
      {hlsError ? <p className="pk-status" role="alert" data-video-error>{hlsError}{src ? <> <a href={src} target="_blank" rel="noopener noreferrer">Open the video in a new tab</a></> : null}</p> : null}
      {embed && (viewer.extras === 'yes' || subtitlesLink) ? <p className="pk-embed-note" role="note" data-embed-note>Speed, quality, picture-in-picture and captions for this {EMBED_LABEL[embed.provider]} video use {EMBED_LABEL[embed.provider]}&apos;s own controls.</p> : null}
      {overlay ? <span className="pk-video-overlay">{overlay}</span> : null}
      {ctaOn && (preview || ctaShown) ? <SafeLink className="pk-btn pk-btn--primary pk-video-cta" href={viewer.ctaUrl} onClick={() => { if (!preview) handlers.onCta?.(); }}>{t(viewer.ctaLabel)}</SafeLink> : null}
      {showPlay ? <button type="button" className="pk-video-play" aria-label={src ? 'Play video' : 'Video placeholder: your video goes here'} onClick={play} tabIndex={src ? 0 : -1} /> : null}
      {mock && preview ? <span className="pk-video-label">Your video goes here</span> : null}
      {viewer.caption ? <p className="pk-video-caption">{t(viewer.caption)}</p> : null}
      {cues && src && videoEl ? <InteractiveLayer video={videoEl} cues={cues} handlers={handlers} preview={preview} tokens={tokens} extrasHost={extrasHost} /> : null}
    </div>
  );
  // VP-067 / VP-068: speed, quality and Picture-in-Picture under the video (an embedded video uses its own player's controls).
  const chooseQuality = (i) => { const v = ref.current; if (v) resume.current = { t: v.currentTime, playing: !v.paused && !v.ended }; setQuality(i); };
  const changeRate = (r) => { setRate(r); applyRate(ref.current, r); };
  const wantsBar = viewer.extras === 'yes' || levels.length > 0;
  const controls = wantsBar && src && !still && !embed ? (
    <PlayerControls speed={viewer.extras === 'yes'} rate={rate} onRate={changeRate} qualities={levels.map((l) => ({ name: l.name, height: l.height }))} quality={quality} onQuality={chooseQuality}
      pip={viewer.extras === 'yes' && pip} onPip={() => { void togglePip(ref.current); }} />
  ) : null;
  if (!cues || !src) return controls ? <>{body}{controls}</> : body;
  return <>{body}{controls}<div ref={setExtrasHost} className="pk-iv-extras-host" /></>;
}

/** Page component: a multi-step lead form (steps, progress, conditional and qualification questions). Answers go through the page's normal lead path. */
export function MultiStepForm({ title, def, anchor }) {
  const { tokens, handlers, preview } = usePage();
  const safeId = String(anchor || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40);
  const formDef = useMemo(() => ({ ...(def && typeof def === 'object' ? def : {}), title: title || def?.title, id: def?.id || 'msf' }), [def, title]);
  const fid = String(formDef.id).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 32) || 'msf';
  return (
    <section className="pk-section pk-msf-section" id={safeId || undefined}>
      <MultiStepFormView
        def={formDef} tokens={tokens} preview={preview}
        onStart={() => handlers.onFormStart?.()}
        onStep={(n) => handlers.onInteraction?.({ kind: 'cue_shown', componentId: `form-${fid}-s${n}`, value: n })}
        onSubmit={(answers) => handlers.onLead?.(answers, { kind: 'lead-form' }) ?? { error: 'Form is not available' }} />
    </section>
  );
}

const DEFAULT_FIELDS = [
  { key: 'name', label: 'Name', type: 'text', required: true },
  { key: 'email', label: 'Email', type: 'email', required: true },
];

/** "After the form is sent" for this page: resolves the setting and, once `done`, starts a redirect (never in the editor preview).
 *  A form's own "After the form is sent" option (set in its Lead form options) wins over the page-wide setting. */
function useAfterSubmitFlow(done, own, answers = null) {
  const { preview } = usePage();
  const page = resolveAfterSubmit(useAfterSubmit());
  // A rule on the form ("when budget is high, open this page") wins over the form's own setting, which wins over the page-wide one.
  const hit = own && answers ? matchAfterRule(own.afterRules, answers) : null;
  const mine = hit
    ? resolveAfterSubmit({ afterSubmitAction: hit.action, afterSubmitUrl: hit.url, afterSubmitButtonText: hit.buttonText })
    : own && (own.afterAction === 'button' || own.afterAction === 'redirect')
      ? resolveAfterSubmit({ afterSubmitAction: own.afterAction, afterSubmitUrl: own.afterUrl, afterSubmitButtonText: own.afterButtonText })
      : own && EDITOR_AFTER_ACTIONS.includes(own.afterAction) && own.afterAction !== 'message'
        ? resolveAfterSubmit({ afterSubmitAction: own.afterAction, afterSubmitUrl: own.afterUrl, afterSubmitButtonText: own.afterButtonText })
        : null;
  const after = mine && mine.action !== 'message' ? mine : page;
  useEffect(() => {
    if (!done || preview || after.action !== 'redirect') return undefined;
    return scheduleRedirect(after.url);
  }, [done, preview, after.action, after.url]);
  // Scroll to a section of the page once the form is sent (smooth only when the visitor allows motion).
  useEffect(() => {
    if (!done || preview || after.action !== 'scroll') return;
    try { document.querySelector(after.url)?.scrollIntoView?.({ behavior: globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ? 'auto' : 'smooth' }); } catch { /* no such section */ }
  }, [done, preview, after.action, after.url]);
  return after;
}
const AfterButton = ({ after }) => (after.action === 'button' ? <a className="pk-btn pk-btn--primary pk-after" href={after.url} {...linkTarget(after.url)} {...(after.download ? { download: '', 'data-lead-magnet': 'download' } : after.calendar ? { 'data-lead-magnet': 'calendar' } : {})}>{after.buttonText}</a> : null);

export { leadErrorText };
const failMessage = (res, fallback) => leadErrorText(typeof res === 'string' ? { error: res } : res, fallback);

/** One page-wide claim so only one gate opens when several forms have it switched on. */
let gateOwner = null;

// A form is "advanced" only when it uses steps, conditional boxes or a qualification question. Every other form renders as it always did.
const isAdvanced = (fields, o) => !!o.qualification || fields.some((f) => Number(f.step) > 1 || (f.showIf && f.showIf.key));

/** The form's boxes in the shape formRules.js validates (dropdown choices as {label,value}, rules as {key,op,value}). */
export function advancedFields(fields, o = {}) {
  const base = fields.map((f) => ({
    ...f,
    options: f.type === 'select' ? (Array.isArray(f.options) ? f.options : parseChoices(f.options).map((c) => ({ label: c, value: c }))) : undefined,   // questions from the form-questions panel already carry {label,value}
    showIf: f.showIf && f.showIf.key && f.showIf.op ? { key: String(f.showIf.key), op: f.showIf.op, value: f.showIf.op === 'in' && typeof f.showIf.value === 'string' ? f.showIf.value.split(',') : f.showIf.value } : undefined,
    required: fieldRequired(f, o.kind),
  }));
  const preset = QUALIFICATION_PRESETS[o.qualification];
  if (preset && !base.some((f) => f.key === preset.key)) base.push({ ...preset, step: Math.max(1, ...base.map((f) => Number(f.step) || 1)) });
  return normalizeFields(base);
}

function LeadFormBody({ title, subtitle, submitLabel = 'Send', successMessage = 'Thanks!', privacy, fields: ownFields = DEFAULT_FIELDS, o, onDone }) {
  const { handlers, preview, tokens, page } = usePage();
  const t = useTokens();
  // Questions chosen in the form-questions panel (config.qualification) are asked after the form's own boxes, unless the form already asks that key. Pages with none render as before.
  const fields = useMemo(() => (o.kind === 'personalizer' ? ownFields : withQualification(ownFields, page?.qualification ?? page?.config?.qualification)), [ownFields, o.kind, page?.qualification, page?.config?.qualification]);
  const [state, setState] = useState({ status: 'idle', error: '' });
  const sendingRef = useRef(false);
  // When the page has a consent notice the visitor must tick it before anything is sent; the tick is sent with the answers.
  const consentNotice = String(page?.consent?.notice ?? page?.config?.consent?.notice ?? '').trim();
  const [consent, setConsent] = useState(false);
  const formError = useAfterSubmit().formError;
  const failText = formError ? t(formError) : 'Could not send. Please try again.';
  const after = useAfterSubmitFlow(state.status === 'done', o, state.answers);
  const advanced = isAdvanced(fields, o) || fields !== ownFields;
  const defs = useMemo(() => (advanced ? advancedFields(fields, o) : []), [advanced, fields, o]);
  const typeOf = Object.fromEntries(fields.map((f) => [f.key, f.type]));
  const [typed, setTyped] = useState({});
  const [step, setStep] = useState(0);
  const [errors, setErrors] = useState({});
  const formEl = useRef(null);
  const valueOf = (f) => (typed[f.key] !== undefined ? typed[f.key] : prefillFor(f.key, tokens) || '');
  const answers = Object.fromEntries(defs.map((f) => [f.key, valueOf(f)]));
  // VP-071 progressive profiling (opt-in per form): a box the visitor's personal link already answers (name, company) is not asked again, but its value is still sent.
  const known = new Set(o.progressive ? profileFields(fields, tokens).known.map((k) => k.key) : []);
  const steps = advanced ? stepsOf(defs, answers).map((st) => ({ ...st, fields: st.fields.filter((f) => !known.has(f.key)) })).filter((st) => st.fields.length).map((st, i) => ({ ...st, index: i })) : [];
  const at = Math.min(step, Math.max(0, steps.length - 1));
  if (state.status === 'done') return <div className="pk-form pk-form--done"><p className="pk-thanks">{t(successMessage) || 'Thanks!'}</p><AfterButton after={after} /></div>;
  const finish = async (data, sendFields) => {
    if (sendingRef.current) return;   // a double tap while the first send is pending
    sendingRef.current = true;
    setState({ status: 'sending', error: '' });
    // Saved the way the timeline's List Builder / Lead Generator saves: answers keyed by the box tokens, with the form's kind.
    // A retry of the same answers carries the same submission id (client.js), so the server stores it once.
    let res;
    try { res = await (handlers.onLead?.(tokenAnswers(sendFields, data), { kind: leadKindFor(o.kind), ...(consentNotice ? { consent: true } : {}) }) ?? { error: 'Form is not available' }); } catch { res = { error: 'network', code: 'NETWORK' }; }
    sendingRef.current = false;
    if (res?.error) { setState({ status: 'idle', error: failMessage(res, failText) }); return; }
    setState({ status: 'done', error: '', answers: data });
    if (o.kind === 'personalizer' && personalizePage(tokenAnswers(sendFields, data))) return;
    onDone?.(data);
  };
  const next = () => {
    const res = validateAnswers(defs, answers, { onlyStep: steps[at].step });
    setErrors(res.errors);
    if (!res.ok) { setTimeout(() => formEl.current?.querySelector?.('[aria-invalid="true"]')?.focus?.(), 0); return; }
    setStep(at + 1);
    setTimeout(() => formEl.current?.querySelector?.('input, select, textarea')?.focus?.(), 0);
  };
  const onSubmit = async (e) => {
    e.preventDefault();
    if (preview) { setState({ status: 'idle', error: 'Preview only: nothing is sent.' }); return; }
    if (consentNotice && !consent && (!advanced || at >= steps.length - 1)) { setState({ status: 'idle', error: leadErrorText({ code: 'CONSENT' }) }); return; }
    if (advanced) {
      if (at < steps.length - 1) { next(); return; }
      const all = validateAnswers(defs, answers);   // only boxes that are shown can be required; answers to hidden boxes are dropped
      if (!all.ok) {
        setErrors(all.errors);
        const bad = steps.find((st) => st.fields.some((f) => all.errors[f.key]));
        if (bad) setStep(bad.index);
        return;
      }
      setErrors({});
      const sent = defs.filter((f) => Object.prototype.hasOwnProperty.call(all.clean, f.key));
      await finish(all.clean, sent);
      return;
    }
    const data = {};
    new FormData(e.currentTarget).forEach((v, k) => { if (k !== 'pk-consent') data[k] = String(v); });
    known.forEach((k) => { data[k] = prefillFor(k, tokens); });   // boxes the personal link answered are not shown but are still sent
    await finish(data, fields);
  };
  const boxStyle = o.boxRadius != null ? { borderRadius: `${o.boxRadius}px` } : undefined;
  const shown = advanced ? (steps[at]?.fields || []) : fields.filter((f) => !known.has(f.key));
  const last = !advanced || at >= steps.length - 1;
  const sendStyle = o.buttonColor ? { background: o.buttonColor, borderColor: o.buttonColor } : undefined;
  return (
    <form className="pk-form" onSubmit={onSubmit} data-kind={o.kind} ref={formEl} noValidate={advanced || undefined}>
      {title ? <AccentText as="h2" className="pk-form-title" text={title} /> : null}
      {subtitle ? <p className="pk-form-sub">{t(subtitle)}</p> : null}
      {o.pointer && !preview ? <PointerHint text={o.pointerText} seconds={o.pointerSeconds} /> : null}
      {advanced && steps.length > 1 ? <p className="pk-steps-progress" aria-live="polite">{`Step ${at + 1} of ${steps.length}`}</p> : null}
      {shown.map((f) => {
        if (advanced) {
          const err = errors[f.key];
          const common = { name: f.key, value: valueOf(f), onChange: (e) => setTyped((st) => ({ ...st, [f.key]: e.target.value })), style: boxStyle, 'aria-invalid': err ? 'true' : undefined, 'aria-describedby': err ? `${f.key}-err` : undefined, 'aria-required': f.required || undefined };
          if (f.type === 'checkbox') {
            return (
              <label key={f.key} className="pk-field pk-field--check" style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <input type="checkbox" name={f.key} checked={['true', 'yes', 'on', '1'].includes(String(valueOf(f)).toLowerCase())} onChange={(e) => setTyped((st) => ({ ...st, [f.key]: e.target.checked ? 'yes' : '' }))} aria-invalid={err ? 'true' : undefined} aria-describedby={err ? `${f.key}-err` : undefined} aria-required={f.required || undefined} />
                <span>{t(f.label)}</span>
                {err ? <span className="pk-field-err" id={`${f.key}-err`} role="alert">{err}</span> : null}
              </label>
            );
          }
          return (
            <label key={f.key} className="pk-field">
              <span className="pk-sr">{f.label}</span>
              {f.type === 'select'
                ? <select {...common}><option value="" disabled>{t(f.placeholder || f.label)}</option>{f.options.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}</select>
                : f.type === 'textarea'
                  ? <textarea {...common} rows={3} placeholder={t(f.placeholder || f.label)} maxLength={2000} />
                  : <input {...common} type={['email', 'tel', 'number', 'date'].includes(typeOf[f.key]) ? typeOf[f.key] : 'text'} placeholder={t(f.placeholder || f.label)} maxLength={2000} />}
              {err ? <span className="pk-field-err" id={`${f.key}-err`} role="alert">{err}</span> : null}
            </label>
          );
        }
        const required = fieldRequired(f, o.kind);
        return (
          <label key={f.key} className="pk-field">
            <span className="pk-sr">{f.label}</span>
            {f.type === 'select'
              ? (
                <select name={f.key} required={required} defaultValue="" style={boxStyle}>
                  <option value="" disabled>{t(f.placeholder || f.label)}</option>
                  {parseChoices(f.options).map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              )
              : f.type === 'textarea'
              ? <textarea name={f.key} rows={3} required={required} placeholder={t(f.placeholder || f.label)} defaultValue={prefillFor(f.key, tokens) || ''} maxLength={2000} style={boxStyle} />
              : <input name={f.key} type={['text', 'email', 'tel', 'number', 'date'].includes(f.type) ? f.type : 'text'} required={required} placeholder={t(f.placeholder || f.label)} defaultValue={prefillFor(f.key, tokens) || ''} maxLength={2000} style={boxStyle} />}
          </label>
        );
      })}
      {consentNotice && last ? <label className="pk-field pk-field--check pk-consent" style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}><input type="checkbox" name="pk-consent" data-pk-consent checked={consent} onChange={(e) => { setConsent(e.target.checked); if (e.target.checked) setState((st) => (st.status === 'idle' && /consent/i.test(st.error) ? { status: 'idle', error: '' } : st)); }} aria-required="true" /><span>{t(consentNotice)}</span></label> : null}
      {!advanced
        ? <button type="submit" className="pk-btn pk-btn--primary" disabled={state.status === 'sending'} style={sendStyle}>{t(submitLabel)}</button>
        : (
          <div className="pk-step-nav">
            {at > 0 ? <button type="button" className="pk-btn pk-btn--secondary" onClick={() => { setErrors({}); setStep(at - 1); }}>Back</button> : null}
            {last
              ? <button key="send" type="submit" className="pk-btn pk-btn--primary" disabled={state.status === 'sending'} style={sendStyle}>{t(submitLabel)}</button>
              : <button key="next" type="button" className="pk-btn pk-btn--primary" onClick={next} style={sendStyle}>Next</button>}
          </div>
        )}
      <p className="pk-status" role="status">{state.error}</p>
      {privacy || o.privacyLink ? <p className="pk-privacy">{privacy ? t(privacy) : null}{privacy && o.privacyLink ? ' ' : null}{o.privacyLink ? <a href={o.privacyLink} target="_blank" rel="noopener noreferrer">{o.privacyLinkText}</a> : null}</p> : null}
      {/* hidden field for scripts (no name, so it is never part of the answers); a person never sees or fills it */}
      <input type="text" data-pk-hp tabIndex={-1} autoComplete="off" aria-hidden="true" style={{ position: 'absolute', left: '-9999px', width: 1, height: 1, opacity: 0 }} />
    </form>
  );
}

/** The design's own form, shown full screen before the page is used (once per visitor). Public page only. */
function FormGate(props) {
  const { page, preview } = usePage();
  const { o } = props;
  const [open, setOpen] = useState(false);
  const token = useRef({}).current;
  useEffect(() => {
    if (preview || !page?.id || typeof document === 'undefined') return undefined;
    if (!o.askEveryVisit && gateSeen(page.id)) return undefined;
    if (gateOwner && gateOwner !== token) return undefined;
    gateOwner = token; setOpen(true);
    return () => { if (gateOwner === token) gateOwner = null; };
  }, [preview, page?.id, o.askEveryVisit, token]);
  if (!open || typeof document === 'undefined') return null;
  const close = () => { if (!o.askEveryVisit) markGateSeen(page.id); setOpen(false); };
  const themed = document.querySelector('.pk-page');
  return createPortal(
    <div className={themed?.className || 'pk-page'} data-pk-gate="1" role="dialog" aria-modal="true" aria-label={props.title || 'Sign up'}
      ref={(el) => { if (el && themed) el.style.cssText = `${themed.style.cssText};position:fixed;inset:0;z-index:2147483000;display:grid;place-items:center;min-height:0;background:rgba(8,12,24,.78);overflow:auto;padding:16px`; }}>
      <div className="pk-gate-card" style={{ background: 'var(--pk-bg, #fff)', color: 'var(--pk-ink, inherit)', borderRadius: 18, padding: 20, width: 'min(460px, 100%)', boxShadow: '0 20px 60px rgba(0,0,0,.45)', position: 'relative' }}>
        <LeadFormBody {...props} o={{ ...o, gate: false }} onDone={() => setTimeout(close, 1600)} />
        {o.skip ? <button type="button" className="pk-gate-skip" onClick={close} style={{ marginTop: 10, background: 'none', border: 0, color: 'inherit', opacity: 0.75, cursor: 'pointer', textDecoration: 'underline', font: 'inherit' }}>{o.skipText}</button> : null}
      </div>
    </div>,
    document.body,
  );
}

/** The form every design uses. `options` adds the List Builder / Lead Generator features (see formOptions.jsx). */
export function LeadForm({ options, ...props }) {
  const o = useMemo(() => normalizeOptions(options), [options]);
  return (
    <>
      <LeadFormBody {...props} o={o} />
      {o.gate ? <FormGate {...props} o={o} /> : null}
      {hasTracking(o) ? <PixelLoader config={o} /> : null}
    </>
  );
}

// In-page anchors (#lead, #contact...) are safe and let buttons scroll to a section.
const anchor = (v) => (/^#[a-z0-9_-]{1,40}$/i.test(String(v || '').trim()) ? String(v).trim() : '');

export function SafeLink({ href, children, className, onClick }) {
  const url = safeUrl(href) || anchor(href);
  if (!url) return null;
  const external = /^https?:/i.test(url);
  return <a className={className} href={url} onClick={onClick} {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>{children}</a>;
}

export function Icon({ name, className = 'pk-ico' }) {
  const d = ICON_PATHS[name];
  if (!d) return null;
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
  );
}

const asList = (v) => (Array.isArray(v) ? v : []);
const split = (s) => String(s || '').split(',').map((x) => x.trim()).filter(Boolean);

/** An email box that records a lead through the page's normal lead handler. */
export function EmailSignup({ placeholder = 'Enter your email', label = 'Subscribe', source = '', className = '' }) {
  const { handlers, preview, page } = usePage();
  const t = useTokens();
  const thanks = useThanks();
  const [state, setState] = useState({ status: 'idle', error: '' });
  const sendingRef = useRef(false);
  const consentNotice = String(page?.consent?.notice ?? page?.config?.consent?.notice ?? '').trim();
  const [consent, setConsent] = useState(false);
  const formError = useAfterSubmit().formError;
  const failText = formError ? t(formError) : 'Could not send. Please try again.';
  const after = useAfterSubmitFlow(state.status === 'done');
  if (state.status === 'done') return <><p className="pk-thanks">{t(thanks) || 'Thanks!'}</p><AfterButton after={after} /></>;
  const onSubmit = async (e) => {
    e.preventDefault();
    if (preview) { setState({ status: 'idle', error: 'Preview only: nothing is sent.' }); return; }
    if (sendingRef.current) return;
    if (consentNotice && !consent) { setState({ status: 'idle', error: leadErrorText({ code: 'CONSENT' }) }); return; }
    const fd = new FormData(e.currentTarget);
    const email = fd.get('email');
    sendingRef.current = true;
    setState({ status: 'sending', error: '' });
    let res;
    try { res = await (handlers.onLead?.({ email: String(email || ''), message: `Signed up: ${source}` }, { kind: 'lead-form', hp: String(fd.get('website') || ''), ...(consentNotice ? { consent: true } : {}) }) ?? { error: 'Form is not available' }); } catch { res = { error: 'network', code: 'NETWORK' }; }
    sendingRef.current = false;
    setState(res?.error ? { status: 'idle', error: failMessage(res, failText) } : { status: 'done', error: '' });
  };
  return (
    <form className={`pk-mini ${className}`} onSubmit={onSubmit}>
      <label className="pk-mini-field"><span className="pk-sr">Email</span><input name="email" type="email" required maxLength={200} placeholder={t(placeholder)} /></label>
      <div aria-hidden="true" style={HONEYPOT_STYLE}><input type="text" name="website" tabIndex={-1} autoComplete="off" defaultValue="" /></div>
      {consentNotice ? <label className="pk-mini-consent" style={{ display: 'flex', gap: 8, alignItems: 'flex-start', fontSize: '0.85em' }}><input type="checkbox" name="pk-consent" data-pk-consent checked={consent} onChange={(e) => setConsent(e.target.checked)} aria-required="true" /><span>{t(consentNotice)}</span></label> : null}
      <button type="submit" className="pk-btn pk-btn--primary" disabled={state.status === 'sending'}>{t(label)}</button>
      <span className="pk-status" role="status">{state.error}</span>
    </form>
  );
}

/* ---------- page sections ---------- */

/**
 * A logo imported from the owner's approved business profile (VP-023): drawn through an <img> only (an SVG is never inline), at its own shape (never stretched),
 * no taller than the slot allows, on a backing chip when the logo and the background would not contrast. A picture that fails to load is dropped (`onFail`), so the
 * page never shows a broken image and the business name shows as text instead.
 */
export function LogoImg({ src, alt, w, h, max, maxW, backing, onFail, className = '' }) {
  const url = safeImageUrl(src);
  if (!url) return null;
  const mh = Math.max(16, Math.min(160, Number(max) || 40)); const mw = Math.max(16, Math.min(320, Number(maxW) || 200));
  const W = Math.round(Number(w)) || 0; const H = Math.round(Number(h)) || 0;
  const img = <img className={`pk-logo-img ${className}`.trim()} src={url} alt={alt} {...(W && H ? { width: W, height: H } : {})} decoding="async" data-logo-img style={{ width: 'auto', height: 'auto', maxHeight: mh, maxWidth: mw, objectFit: 'contain', borderRadius: 0, ...(W && H ? { aspectRatio: `${W} / ${H}` } : {}) }} onError={onFail} />;
  return ['light', 'dark'].includes(backing) ? <span className={`pk-logo-chip pk-logo-chip--${backing}`} data-logo-backing={backing}>{img}</span> : img;
}

export function NavBar({ brand, logo, logoAlt, logoW, logoH, logoMax, logoMaxW, logoBacking, logoMode, links, loginLabel, loginUrl, ctaLabel, ctaUrl }) {
  const t = useTokens();
  const [failed, setFailed] = useState(false);
  const logoUrl = safeImageUrl(logo) || (/^\/landing-art\/[a-z0-9/_-]+\.(webp|png|jpe?g)$/i.test(String(logo || '')) ? logo : '');
  // A logo imported from the approved business profile carries its own size limit (logoMax): it is drawn at its own shape, never the design's 34px square.
  const imported = !!(logoUrl && logoMax && safeImageUrl(logoUrl));
  const showLogo = imported && !failed;
  const logoOnly = showLogo && logoMode === 'logo';
  return (
    <nav className="pk-nav" aria-label="Site">
      <a className="pk-brand" href="#top" {...(showLogo ? { 'data-brand-logo': 'yes' } : {})}>
        {imported ? (showLogo ? <LogoImg src={logoUrl} alt={t(logoAlt) || t(brand)} w={logoW} h={logoH} max={logoMax} maxW={logoMaxW} backing={logoBacking} onFail={() => setFailed(true)} /> : null) : (logoUrl ? <img src={logoUrl} alt={t(logoAlt) || ''} width="34" height="34" /> : null)}
        <span {...(showLogo ? { 'aria-hidden': 'true' } : {})} className={logoOnly ? 'pk-sr' : undefined}>{t(brand)}</span>
      </a>
      <ul className="pk-nav-links">
        {asList(links).map((l, i) => (
          <li key={i}>{safeUrl(l.url) ? <SafeLink href={l.url}>{t(l.label)}</SafeLink> : anchor(l.url) ? <a href={anchor(l.url)}>{t(l.label)}</a> : <span>{t(l.label)}</span>}</li>
        ))}
      </ul>
      <div className="pk-nav-right">
        {loginLabel ? (safeUrl(loginUrl) ? <SafeLink className="pk-nav-login" href={loginUrl}>{t(loginLabel)}</SafeLink> : <span className="pk-nav-login">{t(loginLabel)}</span>) : null}
        {ctaLabel ? <a className="pk-btn pk-btn--primary pk-nav-cta" href={safeUrl(ctaUrl) || anchor(ctaUrl) || '#lead'} {...linkTarget(safeUrl(ctaUrl) || '')}>{t(ctaLabel)}</a> : null}
      </div>
    </nav>
  );
}

const cssImage = (v) => {
  const u = safeImageUrl(v) || (/^\/landing-art\/[a-z0-9/_-]+\.(webp|png|jpe?g)$/i.test(String(v || '')) ? String(v) : '');
  // Never let quotes, brackets, backslashes or spaces anywhere near a style value.
  return u && !/["'()\\\s<>]/.test(u) ? `url(${JSON.stringify(u)})` : '';
};

export function Hero({ variant = 'copy-video-form', logo, logoAlt, logoW, logoH, logoMax, logoMaxW, logoBacking, background, eyebrow, headline, subhead, bullets, chip, photo, slotImage, slotVideo, bakedPlay, formOptions, formTitle, formSubtitle, submitLabel, formFields, privacy, buttons, showForm = 'yes' }) {
  const t = useTokens();
  const fields = asList(formFields).filter((f) => f.key && f.label).map((f) => ({ ...f, key: String(f.key).replace(/[^a-z0-9_]/gi, '').toLowerCase() }));
  // The link that failed to load, not a yes/no flag: fixing a half-typed link in the editor shows the logo again.
  const [failedLogo, setFailedLogo] = useState('');
  const logoFailed = Boolean(logo) && failedLogo === logo;
  return (
    <header className={`pk-hero pk-hero--${variant}${showForm === 'yes' ? '' : ' pk-hero--noform'}`} id="top" style={cssImage(background) ? { '--pk-hero-bg': cssImage(background) } : undefined}>
      <div className="pk-hero-copy">
        {logo && !logoFailed ? <p className="pk-hero-logo"><LogoImg src={t(logo)} alt={t(logoAlt) || ''} w={logoW} h={logoH} max={logoMax} maxW={logoMaxW} backing={logoBacking} onFail={() => setFailedLogo(logo)} /></p> : null}
        {eyebrow ? <span className="pk-eyebrow">{t(eyebrow)}</span> : null}
        <AccentText as="h1" className="pk-headline" text={headline} />
        {subhead ? <p className="pk-subhead">{t(subhead)}</p> : null}
        {asList(bullets).length ? <ul className="pk-bullets">{asList(bullets).map((b, i) => <li key={i}>{t(b.text)}</li>)}</ul> : null}
        {asList(buttons).length ? <div className="pk-actions">{asList(buttons).map((b, i) => <SafeLink key={i} className={`pk-btn pk-btn--${b.style === 'primary' ? 'primary' : 'secondary'}`} href={buttonHref(b)}>{t(b.label)}</SafeLink>)}</div> : null}
      </div>
      <div className="pk-hero-video" id="video">
        <VideoPlayer poster={photo} slotImage={slotImage} slotVideo={slotVideo} bakedPlay={bakedPlay} />
        {chip ? <div className="pk-chip">{t(chip)}</div> : null}
      </div>
      {showForm === 'yes' ? <div className="pk-hero-form" id="lead"><LeadForm options={formOptions} title={formTitle} subtitle={formSubtitle} submitLabel={submitLabel} privacy={privacy} fields={fields.length ? fields : undefined} /></div> : null}
    </header>
  );
}

export function Strip({ kind = 'logos', title, items }) {
  const t = useTokens();
  return (
    <section className={`pk-strip pk-strip--${kind}`}>
      {title ? <p className="pk-strip-title">{t(title)}</p> : null}
      <ul className="pk-strip-row">
        {asList(items).map((it, i) => (
          <li key={i} className="pk-strip-item">
            {kind === 'benefits' ? <>{imgUrl(it.image) ? <img className="pk-strip-photo" src={imgUrl(it.image)} alt={t(it.alt) || ''} loading="lazy" /> : null}<Icon name={it.icon} className="pk-ico pk-ico--lg" /><span><b>{t(it.title)}</b>{it.text ? <small>{t(it.text)}</small> : null}</span></>
              : kind === 'stats' ? <><b className="pk-stat-value">{t(it.value)}</b><span>{t(it.title)}</span></>
                : <span className="pk-logo-word">{t(it.title)}</span>}
          </li>
        ))}
      </ul>
    </section>
  );
}

export function Band({ title, text, buttonLabel, placeholder, social, tagline, brand }) {
  const t = useTokens();
  return (
    <section className="pk-band">
      <div className="pk-band-in">
        {tagline || brand ? <div className="pk-band-brand">{brand ? <b>{t(brand)}</b> : null}{tagline ? <span>{t(tagline)}</span> : null}</div> : null}
        <div className="pk-band-text"><b>{t(title)}</b>{text ? <span>{t(text)}</span> : null}</div>
        <EmailSignup placeholder={placeholder} label={buttonLabel || 'Subscribe'} source={title} className="pk-mini--band" />
        {social ? <p className="pk-social">{t(social)}</p> : null}
      </div>
    </section>
  );
}

/** A contact form band with any number of fields (name, email, company, message...). */
export function ContactBand({ eyebrow, title, text, fields, submitLabel, successMessage, formOptions }) {
  const t = useTokens();
  return (
    <section className="pk-band pk-band--contact" id="contact">
      <div className="pk-band-in pk-band-in--contact">
        <div className="pk-band-text">{eyebrow ? <small className="pk-eyebrow-plain">{t(eyebrow)}</small> : null}<b>{t(title)}</b>{text ? <span>{t(text)}</span> : null}</div>
        <LeadForm options={formOptions} submitLabel={submitLabel || 'Contact us'} successMessage={successMessage} fields={asList(fields).filter((f) => f.key && f.label)} />
      </div>
    </section>
  );
}

export function Footer({ text, links, logo, logoAlt, logoW, logoH, logoMax, logoMaxW, logoBacking, social }) {
  const t = useTokens();
  const [logoFailed, setLogoFailed] = useState(false);
  return (
    <footer className="pk-footer">
      {logoMax && imgUrl(logo) ? (logoFailed ? null : <p className="pk-footer-logo"><LogoImg src={imgUrl(logo)} alt={t(logoAlt) || ''} w={logoW} h={logoH} max={logoMax} maxW={logoMaxW} backing={logoBacking} onFail={() => setLogoFailed(true)} /></p>)
        : imgUrl(logo) ? <img className="pk-footer-logo" src={imgUrl(logo)} alt={t(logoAlt) || ''} height="28" loading="lazy" /> : null}
      {text ? <p>{t(text)}</p> : null}
      {asList(social).filter((i) => i && ICON_PATHS[i.icon] && (safeUrl(i.url) || anchor(i.url))).length ? <div className="pk-footer-social">{asList(social).filter((i) => i && ICON_PATHS[i.icon] && (safeUrl(i.url) || anchor(i.url))).slice(0, 8).map((i, n) => <SafeLink key={n} className="pk-ctabar-social" href={i.url}><Icon name={i.icon} /><span className="pk-sr">{i.icon}</span></SafeLink>)}</div> : null}
      <ul>{asList(links).map((l, i) => <li key={i}>{safeUrl(l.url) ? <SafeLink href={l.url}>{t(l.label)}</SafeLink> : <span>{t(l.label)}</span>}</li>)}</ul>
    </footer>
  );
}

export function TextBlock({ eyebrow, title, text, align = 'center', anchor: anchorName }) {
  const t = useTokens();
  // A menu link such as #services scrolls here. Only a plain name is used as an id, so a saved page cannot inject markup.
  const sectionId = /^[a-z0-9_-]{1,40}$/i.test(String(anchorName || '').trim()) ? String(anchorName).trim() : undefined;
  return (
    <section className={`pk-textblock pk-textblock--${align}`} id={sectionId}>
      {eyebrow ? <span className="pk-eyebrow-plain">{t(eyebrow)}</span> : null}
      {title ? <AccentText as="h2" className="pk-h2" text={title} /> : null}
      {text ? <p className="pk-lede">{t(text)}</p> : null}
    </section>
  );
}

/* ---------- cards (live inside a Grid) ---------- */

const imgUrl = (v) => safeImageUrl(v) || (/^\/landing-art\/[a-z0-9/_-]+\.(webp|png|jpe?g)$/i.test(String(v || '')) ? String(v) : '');

const span = (n) => ({ '--pk-span': Math.max(1, Math.min(6, Number(n) || 1)) });

export function CardShell({ children, columns, tone, className = '' }) {
  return <article className={`pk-card pk-card--${tone || 'plain'} ${className}`} style={span(columns)}>{children}</article>;
}

export function LeadMagnetCard({ columns, tag, title, text, cover, buttonLabel, placeholder }) {
  const t = useTokens();
  return (
    <CardShell columns={columns} className="pk-card--magnet">
      <div className="pk-book" aria-hidden="true"><b>{t(cover || title)}</b></div>
      <div className="pk-magnet-body">
        {tag ? <span className="pk-tag">{t(tag)}</span> : null}
        <h3 className="pk-card-title">{t(title)}</h3>
        {text ? <p className="pk-card-text">{t(text)}</p> : null}
        <EmailSignup placeholder={placeholder} label={buttonLabel || 'Send it to me'} source={title} />
      </div>
    </CardShell>
  );
}

export function TableCard({ columns, title, windowTitle, windowSubtitle, sidebar, kpis, headings, rows }) {
  const t = useTokens();
  const heads = split(headings);
  const body = (
    <>
      {asList(kpis).length ? <div className="pk-kpis">{asList(kpis).map((k, i) => <div key={i} className="pk-kpi-cell"><b>{t(k.value)}</b><span>{t(k.label)}</span></div>)}</div> : null}
      <div className="pk-table" role="table">
        {heads.length ? <div className="pk-tr pk-tr--head" role="row">{heads.map((h, i) => <span key={i} role="columnheader">{h}</span>)}</div> : null}
        {asList(rows).map((r, i) => (
          <div key={i} className="pk-tr" role="row">
            <span className="pk-td-who"><i className="pk-dot">{String(r.name || '?').slice(0, 1).toUpperCase()}</i><b>{t(r.name)}</b></span>
            {r.col2 ? <span>{t(r.col2)}</span> : null}{r.col3 ? <span>{t(r.col3)}</span> : null}
            {r.tag ? <span className="pk-pill">{t(r.tag)}</span> : null}
          </div>
        ))}
      </div>
    </>
  );
  return (
    <CardShell columns={columns} className="pk-card--table">
      {windowTitle || asList(sidebar).length ? (
        <div className="pk-win">
          <div className="pk-win-bar"><span className="pk-win-dots"><i /><i /><i /></span>{windowTitle ? <b>{t(windowTitle)}</b> : null}{windowSubtitle ? <small>{t(windowSubtitle)}</small> : null}</div>
          <div className="pk-win-body">
            <ul className="pk-win-side">{asList(sidebar).map((s, i) => <li key={i} className={i === 0 ? 'is-on' : ''}>{t(s.label)}</li>)}</ul>
            <div>{body}</div>
          </div>
        </div>
      ) : <>{title ? <h3 className="pk-card-title">{t(title)}</h3> : null}{body}</>}
    </CardShell>
  );
}

export function StatsCard({ columns, title, items }) {
  const t = useTokens();
  return (
    <CardShell columns={columns} className="pk-card--stats">
      {title ? <h3 className="pk-card-title">{t(title)}</h3> : null}
      <div className="pk-stats">{asList(items).map((it, i) => <div key={i} className="pk-stat">{it.icon ? <Icon name={it.icon} /> : null}<b>{t(it.value)}</b><span>{t(it.label)}</span></div>)}</div>
    </CardShell>
  );
}

export function ChecklistCard({ columns, title, text, items }) {
  const t = useTokens();
  return (
    <CardShell columns={columns}>
      <h3 className="pk-card-title">{t(title)}</h3>
      {text ? <p className="pk-card-text">{t(text)}</p> : null}
      <ul className="pk-checks">{asList(items).map((it, i) => <li key={i}><Icon name="check" className="pk-ico pk-ico--box" /><span>{t(it.label)}</span>{it.value ? <em>{t(it.value)}</em> : null}</li>)}</ul>
    </CardShell>
  );
}

export function QuoteCard({ columns, heading, quotes }) {
  const t = useTokens();
  return (
    <CardShell columns={columns} className="pk-card--quotes">
      {heading ? <h3 className="pk-card-title">{t(heading)}</h3> : null}
      {asList(quotes).map((q, i) => (
        <figure key={i} className="pk-quote">
          <blockquote>{`\u201C${t(q.text)}\u201D`}</blockquote>
          <figcaption>{imgUrl(q.avatar) ? <img className="pk-avatar" src={imgUrl(q.avatar)} alt={t(q.avatarAlt) || ''} loading="lazy" width="46" height="46" /> : <i className="pk-dot pk-dot--lg">{String(q.name || '?').slice(0, 1).toUpperCase()}</i>}<span><b>{t(q.name)}</b><small>{t(q.role)}</small></span></figcaption>
        </figure>
      ))}
    </CardShell>
  );
}

export function StepsCard({ columns, title, layout = 'list', items }) {
  const t = useTokens();
  return (
    <CardShell columns={columns} className={`pk-card--steps pk-steps--${layout}`}>
      {title ? <h3 className="pk-card-title">{t(title)}</h3> : null}
      <ol className="pk-steps">{asList(items).map((it, i) => <li key={i}><span className="pk-step-n">{i + 1}</span>{it.icon ? <Icon name={it.icon} className="pk-ico pk-ico--lg" /> : null}<b>{t(it.title)}</b>{it.text ? <span>{t(it.text)}</span> : null}</li>)}</ol>
    </CardShell>
  );
}

export function FeaturesCard({ columns, title, items }) {
  const t = useTokens();
  return (
    <CardShell columns={columns}>
      {title ? <h3 className="pk-card-title">{t(title)}</h3> : null}
      <ul className="pk-feats">{asList(items).map((it, i) => <li key={i}><Icon name={it.icon || 'check'} className="pk-ico pk-ico--lg" /><span><b>{t(it.title)}</b>{it.text ? <small>{t(it.text)}</small> : null}</span></li>)}</ul>
    </CardShell>
  );
}

export function FaqCard({ columns, title, items }) {
  const t = useTokens();
  return (
    <CardShell columns={columns}>
      {title ? <h3 className="pk-card-title">{t(title)}</h3> : null}
      {asList(items).map((it, i) => <details key={i} className="pk-faq"><summary>{t(it.q)}</summary><p>{t(it.a)}</p></details>)}
    </CardShell>
  );
}

export function KpiCard({ columns, title, value, note }) {
  const t = useTokens();
  return (
    <CardShell columns={columns}>
      <h3 className="pk-card-title">{t(title)}</h3>
      <b className="pk-kpi-value">{t(value)}</b>
      <svg className="pk-spark" viewBox="0 0 200 60" preserveAspectRatio="none" aria-hidden="true"><path d="M0 52 L25 46 L50 48 L75 36 L100 40 L125 26 L150 30 L175 12 L200 4 L200 60 L0 60 Z" className="pk-spark-area" /><path d="M0 52 L25 46 L50 48 L75 36 L100 40 L125 26 L150 30 L175 12 L200 4" className="pk-spark-line" fill="none" /></svg>
      {note ? <small className="pk-card-text">{t(note)}</small> : null}
    </CardShell>
  );
}

export function ScheduleCard({ columns, title, text, month, days, time, buttonLabel , weekdays }) {
  const t = useTokens();
  return (
    <CardShell columns={columns}>
      <h3 className="pk-card-title">{t(title)}</h3>
      {text ? <p className="pk-card-text">{t(text)}</p> : null}
      {month ? <div className="pk-cal-month">{t(month)}</div> : null}
      <div className="pk-cal-grid pk-cal-head">{(split(weekdays).length === 7 ? split(weekdays) : ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']).map((d, i) => <span key={i}>{d}</span>)}</div>
      <div className="pk-cal-grid">{split(days).map((d, i) => <span key={i} className={`pk-cal-day${d.startsWith('*') ? ' is-on' : ''}`}>{d.replace(/^\*/, '')}</span>)}</div>
      {time ? <div className="pk-cal-time">{t(time)}</div> : null}
      {buttonLabel ? <a className="pk-btn pk-btn--primary" href="#lead">{t(buttonLabel)}</a> : null}
    </CardShell>
  );
}

export function ButtonCard({ columns, eyebrow, title, text, buttons }) {
  const t = useTokens();
  return (
    <CardShell columns={columns}>
      {eyebrow ? <span className="pk-eyebrow-plain">{t(eyebrow)}</span> : null}
      <h3 className="pk-card-title">{t(title)}</h3>
      {text ? <p className="pk-card-text">{t(text)}</p> : null}
      <div className="pk-actions">{asList(buttons).map((b, i) => <SafeLink key={i} className={`pk-btn pk-btn--${b.style === 'primary' ? 'primary' : 'secondary'}`} href={buttonHref(b)}>{t(b.label)}</SafeLink>)}</div>
    </CardShell>
  );
}

export function PageImage({ src, alt, rounded = 'yes', fit, focusX, focusY, ratio, optimise }) {
  const url = safeImageUrl(src) || (/^\/landing-art\/[a-z0-9/_-]+\.(webp|png|jpe?g)$/i.test(String(src || '')) ? src : '');
  if (!url) return null;
  const look = imageLook({ fit, focusX, focusY, ratio });
  const resp = optimise === 'yes' || optimise === true ? responsiveImage(url) : null;
  // Where the resize route does not exist (local dev) the picture falls back to its own link.
  const fallbackToOriginal = (e) => { const el = e.currentTarget; if (el.getAttribute('src') !== url) { el.removeAttribute('srcset'); el.src = url; } };
  return <img className={`pk-image${rounded === 'yes' ? ' pk-image--round' : ''}${look.className}`} src={resp?.src || url} {...(resp?.srcSet ? { srcSet: resp.srcSet, sizes: resp.sizes, onError: fallbackToOriginal } : {})} alt={alt || ''} style={look.style} loading="lazy" decoding="async" {...look.size} />;
}

/** Text with a tick list and a button next to a picture (e.g. "See it in action" with a laptop mock-up), or a banner with a photo behind it. */
export function Showcase({ variant = 'split', title, text, bullets, buttonLabel, buttonUrl, button2Label, button2Url, image, imageAlt, background, side = 'right', points, fit, focusX, focusY, ratio }) {
  const t = useTokens();
  const look = imageLook({ fit, focusX, focusY, ratio });
  const img = safeImageUrl(image) || (/^\/landing-art\/[a-z0-9/_-]+\.(webp|png|jpe?g)$/i.test(String(image || '')) ? image : '');
  return (
    <section className={`pk-showcase pk-showcase--${variant === 'band' ? 'band' : 'split'} pk-showcase--${side === 'left' ? 'left' : 'right'}`} style={cssImage(background) ? { '--pk-showcase-bg': cssImage(background) } : undefined}>
      <div className="pk-showcase-copy">
        {title ? <AccentText as="h2" className="pk-showcase-title" text={title} /> : null}
        {text ? <p className="pk-showcase-text">{t(text)}</p> : null}
        {asList(bullets).length ? <ul className="pk-bullets">{asList(bullets).map((b, i) => <li key={i}>{t(b.text)}</li>)}</ul> : null}
        {buttonLabel ? <SafeLink className="pk-btn pk-btn--primary pk-showcase-btn" href={buttonUrl || '#video'}>{t(buttonLabel)}</SafeLink> : null}
        {button2Label ? <SafeLink className="pk-btn pk-btn--secondary pk-showcase-btn" href={button2Url || '#lead'}>{t(button2Label)}</SafeLink> : null}
      </div>
      {variant === 'band' ? (
        asList(points).length ? <ul className="pk-showcase-points">{asList(points).map((b, i) => <li key={i}>{t(b.text)}</li>)}</ul> : null
      ) : img ? <div className="pk-showcase-art"><img src={img} alt={imageAlt || ''} loading="lazy" decoding="async" {...look.size} {...(look.className ? { className: look.className.trim(), style: look.style } : {})} /></div> : null}
    </section>
  );
}

/** A full-width button bar (usually the last thing on a phone-style page). */
export function CtaBar({ text, label, url, label2, url2, icon, icons, ctaKind }) {
  const t = useTokens();
  const typed = ctaKind && url ? buildCta(ctaKind, { destination: url }) : null; // a number / address typed for Call business / Send email
  const href = (typed?.ok && /^(tel:|mailto:)/i.test(typed.url) ? typed.url : '') || safeUrl(url) || anchor(url) || '#lead';
  const ext = /^https?:/i.test(href) ? { target: '_blank', rel: 'noopener noreferrer' } : {};
  const social = (Array.isArray(icons) ? icons : []).filter((i) => i && ICON_PATHS[i.icon] && (safeUrl(i.url) || anchor(i.url))).slice(0, 6);
  if (!text) {
    const bar = <a className="pk-ctabar" href={href} {...ext}>{icon ? <Icon name={icon} /> : null}<span>{t(label)}</span></a>;
    const second = label2 ? <SafeLink className="pk-ctabar pk-ctabar--second" href={url2 || '#lead'}><span>{t(label2)}</span></SafeLink> : null;
    if (!social.length) return second ? <>{bar}{second}</> : bar;
    return (
      <div className="pk-ctabar pk-ctabar--social">
        <span>{t(label)}</span>
        {social.map((i, n) => <SafeLink key={n} className="pk-ctabar-social" href={i.url}><Icon name={i.icon} /><span className="pk-sr">{i.icon}</span></SafeLink>)}
      </div>
    );
  }
  return (
    <section className="pk-ctabar pk-ctabar--split">
      {icon ? <Icon name={icon} className="pk-ico pk-ico--lg" /> : null}
      <p>{t(text)}</p>
      <a className="pk-btn pk-btn--cta" href={href} {...ext}>{t(label)}</a>
      {label2 ? <SafeLink className="pk-btn pk-btn--secondary" href={url2 || '#lead'}>{t(label2)}</SafeLink> : null}
    </section>
  );
}

/**
 * Video Outreach (Sendspark-style) block under the video: who sent it, Like, the booking button
 * and the booking calendar embedded on the page. The button scrolls to the calendar when there
 * is one, else opens the link.
 */
export function OutreachActions({ senderName, senderTitle, senderPhoto, senderPhotoAlt, like = 'yes', likeLabel = 'Like', likedLabel = 'Liked', ctaLabel, ctaUrl, calendarUrl, calendarTitle }) {
  const t = useTokens();
  const { handlers, preview } = usePage();
  const [liked, setLiked] = useState(false);
  const cal = /^https:\/\//i.test(String(calendarUrl || '')) ? safeUrl(calendarUrl) : '';
  const href = safeUrl(ctaUrl);
  const photo = imgUrl(senderPhoto);
  const name = t(senderName);
  const cta = () => { if (!preview) handlers.onCta?.(); };
  return (
    <section className="pk-outreach" id="lead">
      <div className="pk-outreach-row">
        {name ? (
          <div className="pk-outreach-sender">
            {photo ? <img loading="lazy" decoding="async" src={photo} alt={t(senderPhotoAlt) || ''} width="48" height="48" /> : <span className="pk-outreach-initial" aria-hidden="true">{name.slice(0, 1)}</span>}
            <div><strong>{name}</strong>{senderTitle ? <span>{t(senderTitle)}</span> : null}</div>
          </div>
        ) : null}
        <div className="pk-outreach-buttons">
          {like === 'yes' ? (
            <button type="button" className={`pk-btn pk-btn--secondary pk-like${liked ? ' is-liked' : ''}`} aria-pressed={liked} onClick={() => { if (liked) return; setLiked(true); if (!preview) handlers.onLike?.(); }}>
              <span aria-hidden="true">{liked ? '♥' : '♡'}</span> {liked ? (t(likedLabel) || 'Liked') : (t(likeLabel) || 'Like')}
            </button>
          ) : null}
          {ctaLabel && cal ? (
            <button type="button" className="pk-btn pk-btn--primary" onClick={() => { document.getElementById('pk-outreach-calendar')?.scrollIntoView({ behavior: 'smooth', block: 'center' }); cta(); }}>{t(ctaLabel)}</button>
          ) : ctaLabel && href ? (
            <SafeLink className="pk-btn pk-btn--primary" href={href}><span onClick={cta}>{t(ctaLabel)}</span></SafeLink>
          ) : null}
        </div>
      </div>
      {cal ? (
        <div className="pk-outreach-calendar" id="pk-outreach-calendar">
          {calendarTitle ? <h2 className="pk-h2">{t(calendarTitle)}</h2> : null}
          <iframe src={cal} title={t(calendarTitle) || 'Book a time'} loading="lazy" referrerPolicy="no-referrer-when-downgrade" sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox" />
          {/* some booking pages refuse to be framed and a frame gives no error to react to: the plain link is always there */}
          <p className="pk-outreach-calendar-link"><a href={cal} target="_blank" rel="noopener noreferrer" data-booking-fallback>Calendar not showing? Open the booking page</a></p>
        </div>
      ) : null}
    </section>
  );
}

/**
 * "#lead" buttons scroll to the hero form. Designs without a hero form keep their form in the contact band
 * (id="contact"), so those buttons fall back to it. Done on click, so no element needs a duplicate id.
 */
export function LeadAnchorFallback() {
  useEffect(() => {
    const onClick = (e) => {
      const a = e.target?.closest?.('a[href="#lead"]');
      if (!a || document.getElementById('lead')) return;
      const target = document.getElementById('contact');
      if (!target) return;
      e.preventDefault();
      target.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
    };
    document.addEventListener('click', onClick);
    return () => document.removeEventListener('click', onClick);
  }, []);
  return null;
}

/**
 * A slim strip shown ONLY to someone who opened a personal link (the page knows their name or company):
 * "A personal video for Dana". Generic visitors see nothing, so a design looks exactly as designed for them.
 */
export function PersonalGreeting({ text }) {
  const t = useTokens();
  const { tokens } = usePage();
  const known = ['firstname', 'company'].some((k) => String(tokens?.[k] ?? '').trim());
  const out = known && String(text || '').trim() ? t(text) : '';
  if (!out) return null;
  return <div className="pk-greeting" role="note">{out}</div>;
}
