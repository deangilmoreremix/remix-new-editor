// editor component "Video response request": the page asks the visitor for a short video reply.
// Public side: the visitor presses "Record a video reply" (only then is the camera asked for), sees a live preview,
// presses "Start recording", reviews the take, can record again, ticks the consent box and sends it.
// Cameras that are blocked or missing, and browsers without MediaRecorder, get a clear message and a file picker.
// Nothing is recorded before "Start recording"; nothing is sent without the consent box. The recorder is
// src/lib/recorder/startRecorder.js (loaded only when the visitor asks for the camera); the upload goes through
// the video-response edge function (src/lib/landingPages/videoResponse.js).
import { useEffect, useRef, useState } from 'react';
import { usePage } from './context.js';
import {
  clampSeconds, takeProblem, cameraProblem, submitVideoResponse, baseMime, VR_RECORDER_OPTIONS, VR_DEFAULT_CONSENT, VR_ALLOWED_MIME,
} from '../videoResponse.js';

export const VIDEO_RESPONSE_DEFAULTS = {
  prompt: 'Record a short video reply: tell me what you think and what you need.',
  buttonLabel: 'Record a video reply',
  maxSeconds: 60,
  consentText: VR_DEFAULT_CONSENT,
  askContact: 'yes',
};

const personalLink = () => { try { return new URLSearchParams(globalThis.location?.search || '').get('c') || null; } catch { return null; } };
const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/** Length of a chosen file, read from its metadata. WebM files often report Infinity until seeked. */
function fileDuration(file) {
  return new Promise((resolve) => {
    const v = document.createElement('video');
    const url = URL.createObjectURL(file);
    const timer = setTimeout(() => done(NaN), 8000); // a file the browser cannot open may fire no event at all
    function done(n) { clearTimeout(timer); URL.revokeObjectURL?.(url); resolve(n); }
    v.preload = 'metadata';
    v.onerror = () => done(NaN);
    v.onloadedmetadata = () => {
      if (Number.isFinite(v.duration)) { done(v.duration); return; }
      v.ontimeupdate = () => { v.ontimeupdate = null; done(Number.isFinite(v.duration) ? v.duration : NaN); };
      v.currentTime = 1e101;
    };
    v.src = url;
  });
}

const utmAttribution = () => {
  try {
    const q = new URLSearchParams(globalThis.location?.search || '');
    const out = {};
    for (const k of ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content']) { const v = q.get(k); if (v) out[k] = v.slice(0, 100); }
    return Object.keys(out).length ? out : null;
  } catch { return null; }
};

export function VideoResponseRequest(props) {
  const { prompt, buttonLabel, consentText, askContact } = { ...VIDEO_RESPONSE_DEFAULTS, ...props };
  const maxSeconds = clampSeconds(props.maxSeconds ?? VIDEO_RESPONSE_DEFAULTS.maxSeconds);
  const { page, preview } = usePage();
  const [phase, setPhase] = useState('idle'); // idle | asking | ready | recording | review | sending | done
  const [error, setError] = useState('');
  const [canRecord, setCanRecord] = useState(true);
  const [elapsed, setElapsed] = useState(0);
  const [take, setTake] = useState(null); // { blob, durationS, url }
  const [consent, setConsent] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const submissionRef = useRef(''); // one retry key per take: sending the same take twice stores one reply
  const liveRef = useRef(null);
  const streamRef = useRef(null);
  const recRef = useRef(null);
  const tickRef = useRef(null);
  const startedAt = useRef(0);

  const stopStream = () => { streamRef.current?.getTracks?.().forEach((t) => t.stop()); streamRef.current = null; };
  useEffect(() => () => { clearInterval(tickRef.current); stopStream(); }, []);
  useEffect(() => () => { if (take?.url) URL.revokeObjectURL?.(take.url); }, [take]);
  useEffect(() => { if (liveRef.current && streamRef.current && (phase === 'ready' || phase === 'recording')) liveRef.current.srcObject = streamRef.current; }, [phase]);

  if (preview) {
    return (
      <section className="pk-section pk-vr" aria-label="Video response request (preview)">
        <p className="pk-vr-prompt">{prompt}</p>
        <button type="button" className="pk-btn pk-btn--primary" disabled>{buttonLabel}</button>
        <p className="pk-vr-note">Preview: visitors can record up to {maxSeconds} seconds, or choose a video file. Replies appear in the Leads tab under "Video replies".</p>
      </section>
    );
  }

  const openCamera = async () => {
    setError('');
    if (!globalThis.navigator?.mediaDevices?.getUserMedia || typeof globalThis.MediaRecorder !== 'function') { setCanRecord(false); setError(cameraProblem(null)); return; }
    setPhase('asking');
    try {
      streamRef.current = await globalThis.navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' }, audio: true });
      setPhase('ready');
    } catch (err) {
      setCanRecord(false); setPhase('idle'); setError(cameraProblem(err));
    }
  };

  const start = async () => {
    setError('');
    try {
      const { startMediaRecorder } = await import('../../recorder/startRecorder.js');
      recRef.current = await startMediaRecorder({ prefix: 'reply-', timestamp: Date.now(), stream: streamRef.current, recorderOptions: VR_RECORDER_OPTIONS });
      startedAt.current = Date.now(); setElapsed(0); setPhase('recording');
      tickRef.current = setInterval(() => {
        const s = (Date.now() - startedAt.current) / 1000; setElapsed(s);
        if (s >= maxSeconds) finish();
      }, 250);
    } catch (err) {
      setError(err?.message || 'Could not start recording.');
    }
  };

  const finish = async () => {
    clearInterval(tickRef.current);
    const rec = recRef.current; if (!rec) return; recRef.current = null;
    const durationS = Math.min((Date.now() - startedAt.current) / 1000, maxSeconds);
    try {
      const done = await rec.stopAndWaitUntilDone();
      const blob = await done.data();
      done.releaseData?.();
      stopStream();
      setTake({ blob: new Blob([blob], { type: baseMime(done.mimeType) }), durationS, url: URL.createObjectURL?.(blob) || '' });
      setPhase('review');
    } catch (err) {
      setError(err?.message || 'The recording failed. Please try again.'); setPhase('idle');
    }
  };

  const again = () => { submissionRef.current = ''; setTake(null); setError(''); setPhase('idle'); openCamera(); };

  const chooseFile = async (e) => {
    const file = e.target.files?.[0]; e.target.value = '';
    if (!file) return;
    setError('');
    const badType = takeProblem({ size: file.size, durationS: 30, mime: file.type, maxSeconds }); // type and size first, no need to open the file
    if (badType) { setError(badType); return; }
    const durationS = await fileDuration(file);
    if (!Number.isFinite(durationS)) { setError('We could not read the length of that video. Try a WebM or MP4 file.'); return; }
    const bad = takeProblem({ size: file.size, durationS, mime: file.type, maxSeconds });
    if (bad) { setError(bad); return; }
    submissionRef.current = ''; setTake({ blob: file, durationS, url: URL.createObjectURL?.(file) || '' }); setPhase('review');
  };

  const send = async () => {
    if (!consent || !take) return;
    setPhase('sending'); setError('');
    const res = await submitVideoResponse({
      pageId: page?.id, contactId: personalLink(), blob: take.blob, durationS: take.durationS, consent: true, consentText,
      name: askContact === 'yes' ? name.trim() : '', email: askContact === 'yes' ? email.trim() : '', maxSeconds,
      submissionId: submissionRef.current || (submissionRef.current = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`), attribution: utmAttribution(),
    });
    if (res.ok) { setPhase('done'); setTake(null); } else { setError(res.error || 'Could not send.'); setPhase('review'); }
  };

  if (phase === 'done') {
    return <section className="pk-section pk-vr" aria-label="Video reply sent"><p className="pk-vr-prompt" role="status">Thank you. Your video reply was sent.</p></section>;
  }

  return (
    <section className="pk-section pk-vr" aria-label="Send a video reply">
      <p className="pk-vr-prompt">{prompt}</p>
      {phase === 'idle' || phase === 'asking' ? (
        <div className="pk-vr-row">
          {canRecord ? <button type="button" className="pk-btn pk-btn--primary" onClick={openCamera} disabled={phase === 'asking'}>{phase === 'asking' ? 'Waiting for camera permission…' : buttonLabel}</button> : null}
          <label className="pk-btn pk-btn--secondary pk-vr-file">
            Choose a video file
            <input type="file" accept={VR_ALLOWED_MIME.join(',')} onChange={chooseFile} style={{ position: 'absolute', opacity: 0, width: 1, height: 1 }} aria-label="Choose a video file to send" />
          </label>
        </div>
      ) : null}
      {phase === 'ready' || phase === 'recording' ? (
        <div className="pk-vr-stage">
          <video ref={liveRef} className="pk-vr-video" autoPlay muted playsInline aria-label="Camera preview" />
          <div className="pk-vr-row">
            {phase === 'ready' ? <button type="button" className="pk-btn pk-btn--primary" onClick={start}>Start recording</button> : <button type="button" className="pk-btn pk-btn--primary" onClick={finish}>Stop</button>}
            <span className="pk-vr-timer" aria-live="off">{phase === 'recording' ? `Recording ${mmss(elapsed)} of ${mmss(maxSeconds)}` : `Up to ${maxSeconds} seconds. Nothing is recorded until you press Start.`}</span>
          </div>
        </div>
      ) : null}
      {phase === 'review' || phase === 'sending' ? (
        <div className="pk-vr-stage">
          {take?.url ? <video className="pk-vr-video" src={take.url} controls playsInline aria-label="Preview of your reply" /> : null}
          <p className="pk-vr-note">Length {mmss(take?.durationS || 0)}. Nothing has been sent yet.</p>
          {askContact === 'yes' ? (
            <div className="pk-vr-row">
              <input type="text" placeholder="Your name (optional)" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} aria-label="Your name (optional)" />
              <input type="email" placeholder="Your email (optional)" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={254} aria-label="Your email (optional)" />
            </div>
          ) : null}
          <label className="pk-vr-consent"><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} /> <span>{consentText}</span></label>
          <div className="pk-vr-row">
            <button type="button" className="pk-btn pk-btn--primary" onClick={send} disabled={!consent || phase === 'sending'}>{phase === 'sending' ? 'Sending…' : 'Send my reply'}</button>
            <button type="button" className="pk-btn pk-btn--secondary" onClick={again} disabled={phase === 'sending'}>Record again</button>
          </div>
        </div>
      ) : null}
      {error ? <p className="pk-vr-error" role="alert">{error}</p> : null}
    </section>
  );
}

export const videoResponseConfig = {
  label: 'Video response request',
  fields: {
    prompt: { type: 'textarea', label: 'What you ask the visitor to say' },
    buttonLabel: { type: 'text', label: 'Record button text' },
    maxSeconds: { type: 'number', label: 'Longest reply in seconds (30 to 120)', min: 30, max: 120 },
    consentText: { type: 'textarea', label: 'Consent checkbox text (the visitor must tick it)' },
    askContact: { type: 'radio', label: 'Ask for name and email (optional for the visitor)', options: [{ label: 'Yes', value: 'yes' }, { label: 'No', value: 'no' }] },
  },
  defaultProps: { ...VIDEO_RESPONSE_DEFAULTS },
  render: (p) => <VideoResponseRequest {...p} />,
};
