// The video report maker page. It fetches one finished audit's script, optionally asks the server for a voiceover (made with the person's own OpenAI
// key), then renders the video HERE, in this browser, with Remotion's web renderer (WebCodecs). The finished file stays on the person's device.
// Remotion is used under its own licence: https://www.remotion.dev/license (the key comes from the operator's setting, 'free-license' by default).
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { canRenderMediaOnWeb, renderMediaOnWeb } from '@remotion/web-renderer';
import { ReportVideo, SIZE, planFrames } from './ReportVideo.jsx';
import { captionCues, pickVoices, sceneAt, sceneTimes, speechRate, toScriptText, toSrt, toVtt } from './video-speech.js';

// Set by mountVideoApp for the screen that is open (the studio hands over its toolbox: requests through the host's fetch, saving files, going back).
let ctx = null;
let API = '';
let id = '';
const WRITE = { 'content-type': 'application/json' };

const say = async (res, fallback) => { try { const j = await res.json(); return j.message || fallback; } catch { return fallback; } };

/** The length of an MP3 in seconds, from the browser's own decoder. */
async function audioSeconds(blob) {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (Ctx) {
    const c = new Ctx();
    try { return (await c.decodeAudioData(await blob.arrayBuffer())).duration; } catch { /* fall through to an estimate */ } finally { c.close().catch(() => {}); }
  }
  return blob.size / 16000; // 128 kbit/s
}

/** Saves some text as a file on the person's device (nothing goes to the server). */
function saveText(name, text, type) { ctx.saveText(name, text, type); }

/**
 * A free voice that needs no key: the browser's own speech (Web Speech API). It plays through the speakers only; a web page cannot record it into the video
 * file, so this offers a narrated preview, the script and captions instead, and says so. With a video element it speaks each scene as the video plays.
 */
function Narrator({ script, frames, videoRef, canFollow }) {
  const supported = typeof window !== 'undefined' && 'speechSynthesis' in window && typeof window.SpeechSynthesisUtterance === 'function';
  const times = useMemo(() => sceneTimes(frames, SIZE.fps), [frames]);
  const [voices, setVoices] = useState([]);
  const [name, setName] = useState('');
  const [now, setNow] = useState(-1);
  const [follow, setFollow] = useState(false);
  const token = useRef(0);
  const last = useRef(-1);
  const nameRef = useRef('');
  nameRef.current = name;

  useEffect(() => {
    if (!supported) return undefined;
    const synth = window.speechSynthesis;
    const load = () => { const v = pickVoices(synth.getVoices(), navigator.language); setVoices(v); setName((n) => (n && v.some((x) => x.name === n) ? n : (v[0] && v[0].name) || '')); };
    load(); synth.addEventListener('voiceschanged', load);
    return () => { synth.removeEventListener('voiceschanged', load); token.current++; synth.cancel(); };
  }, [supported]);

  function speak(i, then) {
    const synth = window.speechSynthesis; const sc = script.scenes[i]; if (!sc) return;
    const u = new window.SpeechSynthesisUtterance(sc.narration);
    const v = synth.getVoices().find((x) => x.name === nameRef.current);
    if (v) { u.voice = v; u.lang = v.lang; }
    const t = times[i]; u.rate = speechRate(sc.narration, t ? t.end - t.start : sc.seconds);
    u.onstart = () => setNow(i); u.onend = then || null; u.onerror = () => setNow(-1);
    synth.speak(u);
  }
  function stop() { token.current++; last.current = -1; if (supported) window.speechSynthesis.cancel(); setNow(-1); }
  function preview() {
    stop(); const mine = token.current;
    const go = (i) => { if (mine !== token.current) return; if (i >= script.scenes.length) { setNow(-1); return; } speak(i, () => go(i + 1)); };
    go(0);
  }

  // While a finished video plays, speak each scene as it starts; pausing, seeking or ending stops the voice.
  useEffect(() => {
    const v = videoRef && videoRef.current;
    if (!supported || !v || !follow || !canFollow) return undefined;
    const sync = () => { const i = sceneAt(times, v.currentTime); if (i !== last.current) { last.current = i; window.speechSynthesis.cancel(); speak(i); } };
    const off = () => { last.current = -1; window.speechSynthesis.cancel(); setNow(-1); };
    v.addEventListener('timeupdate', sync); v.addEventListener('play', sync); v.addEventListener('pause', off); v.addEventListener('seeking', off); v.addEventListener('ended', off);
    return () => { v.removeEventListener('timeupdate', sync); v.removeEventListener('play', sync); v.removeEventListener('pause', off); v.removeEventListener('seeking', off); v.removeEventListener('ended', off); off(); };
  }, [supported, follow, canFollow, times, script]);

  const cues = useMemo(() => captionCues(script.scenes, times), [script, times]);
  const slug = String(script.host).replace(/[^a-z0-9.-]+/gi, '-').toLowerCase();
  return (
    <div className="vid-free">
      <h3>Free browser voice (no key)</h3>
      <p className="muted small">Your browser can read the script aloud for free. It plays through your speakers only: a web page cannot record it into the video file, so the downloaded video stays silent unless you add the OpenAI voice. Use it to hear the wording, or download the script and captions to voice or caption the video in an editor.</p>
      {supported && voices.length ? (
        <div>
          <label className="vid-field">Browser voice
            <select value={name} onChange={(e) => { setName(e.target.value); stop(); }}>{voices.map((v) => <option key={v.name} value={v.name}>{v.name} ({v.lang}{v.local ? '' : ', online'})</option>)}</select>
          </label>
          <p className="muted small">Voices marked “online” may send the words to the browser maker’s speech service. The others run on this device.</p>
          <p>
            <button type="button" className="btn ghost" onClick={preview}>Hear the script</button>{' '}
            <button type="button" className="btn ghost" onClick={stop} disabled={now < 0}>Stop</button>
          </p>
          {videoRef ? (
            <label className="vid-check">
              <input type="checkbox" checked={follow && canFollow} disabled={!canFollow} onChange={(e) => { setFollow(e.target.checked); stop(); }} /> Speak the script while the video above plays
              {canFollow ? null : <span className="muted small"> (this video already has a voice)</span>}
            </label>
          ) : null}
          {now >= 0 ? <p className="vid-now" aria-live="polite">Speaking scene {now + 1} of {script.scenes.length}: {script.scenes[now].heading}</p> : null}
        </div>
      ) : <p className="muted">{supported ? 'This browser has not offered any voices yet. Try again in a moment, or use the downloads.' : 'This browser has no built-in voices. The script and captions below still work.'}</p>}
      <p>
        <button type="button" className="btn ghost" onClick={() => saveText(`smart-reports-${slug}-script.txt`, toScriptText(script, times), 'text/plain;charset=utf-8')}>Download the script</button>{' '}
        <button type="button" className="btn ghost" onClick={() => saveText(`smart-reports-${slug}.srt`, toSrt(cues), 'application/x-subrip;charset=utf-8')}>Captions (.srt)</button>{' '}
        <button type="button" className="btn ghost" onClick={() => saveText(`smart-reports-${slug}.vtt`, toVtt(cues), 'text/vtt;charset=utf-8')}>Captions (.vtt)</button>
      </p>
      <p className="muted small">Caption times match the silent video ({Math.round(times.length ? times[times.length - 1].end : 0)} seconds).</p>
    </div>
  );
}

function App() {
  const [state, setState] = useState({ phase: 'loading' });
  const [from, setFrom] = useState('');
  const [closing, setClosing] = useState('');
  const [voice, setVoice] = useState(false);
  const [voiceName, setVoiceName] = useState('alloy');
  const [progress, setProgress] = useState(0);
  const abort = useRef(null);
  const urls = useRef([]);
  const player = useRef(null);

  useEffect(() => {
    if (!/^[a-f0-9]{32}$/.test(id)) { setState({ phase: 'error', message: 'Open this page from a finished audit.' }); return; }
    ctx.raw(`${API}/${id}/video-script`, { headers: { Accept: 'application/json' } })
      .then(async (r) => (r.ok ? setState({ phase: 'ready', ...(await r.json()) }) : setState({ phase: 'error', message: await say(r, 'This audit cannot be made into a video.') })))
      .catch(() => setState({ phase: 'error', message: 'Could not load the audit. Check your connection.' }));
    return () => urls.current.forEach((u) => ctx.freeUrl(u));
  }, []);

  async function make() {
    const { script, licenseKey } = state;
    const keep = (blob) => { const u = ctx.blobUrl(blob); urls.current.push(u); return u; };
    abort.current = new AbortController();
    setProgress(0);
    try {
      setState((s) => ({ ...s, phase: 'working', step: 'Checking this browser' }));
      // Prefer MP4 (plays everywhere); fall back to WebM where the browser cannot encode H.264.
      let target = null;
      for (const t of [{ container: 'mp4', videoCodec: 'h264', ext: 'mp4' }, { container: 'webm', videoCodec: 'vp9', ext: 'webm' }]) {
        const ok = await canRenderMediaOnWeb({ container: t.container, videoCodec: t.videoCodec, width: SIZE.width, height: SIZE.height, muted: !voice }).catch(() => null);
        if (ok && ok.canRender) { target = t; break; }
      }
      if (!target) throw new Error('This browser cannot make videos. Use Chrome or Edge 94+, Firefox 130+ or Safari 26+.');

      setState((s) => ({ ...s, step: 'Getting the screenshots' }));
      const images = {};
      for (const name of [...new Set(script.scenes.map((x) => x.image).filter(Boolean))]) {
        try { const r = await ctx.raw(`${API}/${id}/assets/${name}`, { headers: { Accept: 'image/*' } }); if (r.ok) images[name] = keep(await r.blob()); } catch { /* the scene explains instead */ }
      }

      let audioUrl = null; let seconds = null;
      if (voice) {
        setState((s) => ({ ...s, step: 'Recording the voiceover' }));
        const r = await ctx.raw(`${API}/${id}/voiceover`, { method: 'POST', headers: WRITE, body: JSON.stringify({ voice: voiceName }), signal: abort.current.signal });
        if (!r.ok) throw new Error(await say(r, 'The voiceover could not be made. Untick it to make a silent video.'));
        const blob = await r.blob();
        audioUrl = keep(blob); seconds = await audioSeconds(blob);
      }

      const frames = planFrames(script.scenes, seconds);
      const total = frames.reduce((a, b) => a + b, 0);
      setState((s) => ({ ...s, step: 'Making the video' }));
      const props = { script, images, frames, audioUrl, from: from.trim().slice(0, 60), closing: closing.trim().slice(0, 40) };
      const result = await renderMediaOnWeb({
        composition: { id: 'report', component: ReportVideo, width: SIZE.width, height: SIZE.height, fps: SIZE.fps, durationInFrames: total, defaultProps: props },
        inputProps: props, container: target.container, videoCodec: target.videoCodec, muted: !audioUrl, videoBitrate: 'medium',
        signal: abort.current.signal, licenseKey, onProgress: (p) => setProgress(p.progress),
      });
      const blob = await result.getBlob();
      setState((s) => ({ ...s, phase: 'done', videoUrl: keep(blob), ext: target.ext, bytes: blob.size, seconds: Math.round(total / SIZE.fps), frames, hasAudio: Boolean(audioUrl) }));
    } catch (e) {
      const cancelled = abort.current && abort.current.signal.aborted;
      setState((s) => ({ ...s, phase: 'ready', error: cancelled ? 'Cancelled.' : (e && e.message) || 'The video could not be made.' }));
    }
  }

  if (state.phase === 'loading') return <p className="muted">Loading…</p>;
  if (state.phase === 'error') return <div className="card"><p>{state.message}</p><p><button type="button" className="link" onClick={() => ctx.go('audit', {})}>Back to the free site audit</button></p></div>;

  const { script } = state;
  return (
    <div className="vid">
      <h1>Video report</h1>
      <p className="muted">A short video about {script.host}: its score, its first screen, the top fixes and a call to action. It is made in this browser and the file goes straight to your device; nothing is stored on the server.</p>
      {state.phase === 'done' ? (
        <div className="card">
          <video className="vid-player" src={state.videoUrl} controls playsInline ref={player} />
          <p className="muted">{state.seconds} seconds, {(state.bytes / 1e6).toFixed(1)} MB.</p>
          <Narrator script={script} frames={state.frames} videoRef={player} canFollow={!state.hasAudio} />
          <p><a className="btn primary" href={state.videoUrl} download={`smart-reports-${String(script.host).replace(/[^a-z0-9.-]+/gi, '-').toLowerCase()}.${state.ext}`}>Download the video</a>{' '}
            <button type="button" className="btn ghost" onClick={() => setState((s) => ({ ...s, phase: 'ready', error: null }))}>Change it</button></p>
        </div>
      ) : (
        <div className="card">
          <label className="vid-field">Your name or agency (shown on the video, optional)
            <input type="text" maxLength={60} value={from} onChange={(e) => setFrom(e.target.value)} disabled={state.phase === 'working'} />
          </label>
          <label className="vid-field">Closing line (optional)
            <input type="text" maxLength={40} placeholder="Want these fixed?" value={closing} onChange={(e) => setClosing(e.target.value)} disabled={state.phase === 'working'} />
          </label>
          <label className="vid-check">
            <input type="checkbox" checked={voice} disabled={!state.canVoice || state.phase === 'working'} onChange={(e) => setVoice(e.target.checked)} /> Add a spoken voiceover
          </label>
          {state.canVoice ? (
            <label className="vid-field">Voice
              <select value={voiceName} onChange={(e) => setVoiceName(e.target.value)} disabled={!voice || state.phase === 'working'}>{state.voices.map((v) => <option key={v} value={v}>{v}</option>)}</select>
            </label>
          ) : <p className="muted">A voiceover uses your own OpenAI key from your API settings. Without one the video is silent, with the words on screen.</p>}
          <Narrator script={script} frames={planFrames(script.scenes, null)} videoRef={null} canFollow={false} />
          <details className="vid-script"><summary>What the video says ({Math.round(script.seconds)} seconds)</summary><ol>{script.scenes.map((s) => <li key={s.id}>{s.narration}</li>)}</ol></details>
          {state.error ? <p className="vid-error" role="alert">{state.error}</p> : null}
          {state.phase === 'working' ? (
            <div>
              <p>{state.step}…</p>
              <div className="bar-track thick" role="progressbar" aria-valuenow={Math.round(progress * 100)} aria-valuemin={0} aria-valuemax={100}><div className="bar-fill good" style={{ width: `${Math.round(progress * 100)}%` }} /></div>
              <p><button type="button" className="btn ghost" onClick={() => abort.current && abort.current.abort()}>Cancel</button></p>
            </div>
          ) : <p><button type="button" className="btn primary" onClick={make}>Make the video</button></p>}
        </div>
      )}
    </div>
  );
}

/** Draws the video maker into the studio's mount element. Returns { destroy() }. */
export function mountVideoApp(scope) {
  ctx = scope; API = `${scope.api}/jobs`; id = scope.params.get('id').toLowerCase();
  scope.root.textContent = '';
  const root = createRoot(scope.root);
  root.render(<App />);
  return { destroy() { try { root.unmount(); } catch (e) { /* already gone */ } } };
}
