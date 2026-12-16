// The video report maker page. It fetches one finished audit's script, optionally asks the server for a voiceover (made with the person's own OpenAI
// key), then renders the video HERE, in this browser, with Remotion's web renderer (WebCodecs). The finished file stays on the person's device.
// Remotion is used under its own licence: https://www.remotion.dev/license (the key comes from the operator's setting, 'free-license' by default).
import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { canRenderMediaOnWeb, renderMediaOnWeb } from '@remotion/web-renderer';
import { ReportVideo, SIZE, planFrames } from './ReportVideo.jsx';

const BASE = '/_gate/free-audit';
const API = `${BASE}/api/jobs`;
const WRITE = { 'x-requested-with': 'phantomreach', 'content-type': 'application/json' };
const id = new URLSearchParams(location.search).get('id') || '';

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

function App() {
  const [state, setState] = useState({ phase: 'loading' });
  const [from, setFrom] = useState('');
  const [closing, setClosing] = useState('');
  const [voice, setVoice] = useState(false);
  const [voiceName, setVoiceName] = useState('alloy');
  const [progress, setProgress] = useState(0);
  const abort = useRef(null);
  const urls = useRef([]);

  useEffect(() => {
    if (!/^[a-f0-9]{32}$/.test(id)) { setState({ phase: 'error', message: 'Open this page from a finished audit.' }); return; }
    fetch(`${API}/${id}/video-script`, { credentials: 'same-origin' })
      .then(async (r) => (r.ok ? setState({ phase: 'ready', ...(await r.json()) }) : setState({ phase: 'error', message: await say(r, 'This audit cannot be made into a video.') })))
      .catch(() => setState({ phase: 'error', message: 'Could not load the audit. Check your connection.' }));
    return () => urls.current.forEach((u) => URL.revokeObjectURL(u));
  }, []);

  async function make() {
    const { script, licenseKey } = state;
    const keep = (blob) => { const u = URL.createObjectURL(blob); urls.current.push(u); return u; };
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
        try { const r = await fetch(`${API}/${id}/assets/${name}`, { credentials: 'same-origin' }); if (r.ok) images[name] = keep(await r.blob()); } catch { /* the scene explains instead */ }
      }

      let audioUrl = null; let seconds = null;
      if (voice) {
        setState((s) => ({ ...s, step: 'Recording the voiceover' }));
        const r = await fetch(`${API}/${id}/voiceover`, { method: 'POST', headers: WRITE, body: JSON.stringify({ voice: voiceName }), credentials: 'same-origin', signal: abort.current.signal });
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
      setState((s) => ({ ...s, phase: 'done', videoUrl: keep(blob), ext: target.ext, bytes: blob.size, seconds: Math.round(total / SIZE.fps) }));
    } catch (e) {
      const cancelled = abort.current && abort.current.signal.aborted;
      setState((s) => ({ ...s, phase: 'ready', error: cancelled ? 'Cancelled.' : (e && e.message) || 'The video could not be made.' }));
    }
  }

  if (state.phase === 'loading') return <p className="muted">Loading…</p>;
  if (state.phase === 'error') return <div className="card"><p>{state.message}</p><p><a href={BASE}>Back to the free site audit</a></p></div>;

  const { script } = state;
  return (
    <div className="vid">
      <h1>Video report</h1>
      <p className="muted">A short video about {script.host}: its score, its first screen, the top fixes and a call to action. It is made in this browser and the file goes straight to your device; nothing is stored on the server.</p>
      {state.phase === 'done' ? (
        <div className="card">
          <video className="vid-player" src={state.videoUrl} controls playsInline />
          <p className="muted">{state.seconds} seconds, {(state.bytes / 1e6).toFixed(1)} MB.</p>
          <p><a className="btn primary" href={state.videoUrl} download={`phantom-reach-${String(script.host).replace(/[^a-z0-9.-]+/gi, '-').toLowerCase()}.${state.ext}`}>Download the video</a>{' '}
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

createRoot(document.getElementById('app')).render(<App />);
