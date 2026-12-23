/**
 * "Free AI (on this device)": summarise, classify, sentiment, marketing copy, proposal, business report, voiceover
 * and captions. Runs in this browser. A model is only downloaded after the person agrees, can be cancelled, and is
 * released from memory on request. Without a usable device the tasks use built-in rules. No hosted or paid AI is called.
 */
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import {
  DRAFT_LABEL, DownloadConsentError, FreeAiEngine, TranscriptHelper, VOICES, VoiceoverHelper,
  classify, decodeToMono16k, draftBusinessReport, draftMarketingCopy, draftProposal, previewWithBrowserVoice, sentiment, summarize,
  type EngineState, type TaskResult, type TranscriptResult, type VoiceoverResult,
} from '../../lib/freeAI';

export type FreeAiPanelProps = {
  /** Accent colour of the host app (outline buttons, progress). */
  accent?: string
  /** Text to start from (for example the email or script the person is working on). */
  initialText?: string
  /** Business facts to start the report from. */
  business?: Record<string, string>
  /** An engine to use instead of the default one (tests and hosts that supply their own worker). */
  engine?: FreeAiEngine
}

type Task = 'summarize' | 'classify' | 'sentiment' | 'copy' | 'proposal' | 'report' | 'voiceover' | 'captions'
const TASKS: { id: Task; label: string }[] = [
  { id: 'summarize', label: 'Summarise' }, { id: 'classify', label: 'Classify' }, { id: 'sentiment', label: 'Sentiment' },
  { id: 'copy', label: 'Marketing copy' }, { id: 'proposal', label: 'Proposal' }, { id: 'report', label: 'Business report' },
  { id: 'voiceover', label: 'Voiceover' }, { id: 'captions', label: 'Captions' },
];
const TEXT_TASKS: Task[] = ['summarize', 'classify', 'sentiment', 'copy', 'proposal', 'report'];

const field: CSSProperties = { width: '100%', background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.14)', borderRadius: 8, color: 'inherit', padding: '8px 10px', fontSize: 13 };
const lines = (s: string) => s.split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
const download = (name: string, text: string | Blob, type = 'text/plain;charset=utf-8') => {
  const url = URL.createObjectURL(text instanceof Blob ? text : new Blob([text], { type }));
  const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

export function FreeAiPanel({ accent = '#d9ff00', initialText = '', business = {}, engine: engineIn }: FreeAiPanelProps) {
  const engine = useMemo(() => engineIn ?? new FreeAiEngine(), [engineIn]);
  const voice = useRef<VoiceoverHelper | null>(null);
  const captions = useRef<TranscriptHelper | null>(null);
  const abort = useRef<AbortController | null>(null);
  const [st, setSt] = useState<EngineState>(engine.state);
  const [task, setTask] = useState<Task>('summarize');
  const [text, setText] = useState(initialText);
  const [labels, setLabels] = useState('interested, not interested, needs more information');
  const [brief, setBrief] = useState({ product: '', audience: '', tone: 'friendly', goal: '', points: '' });
  const [prop, setProp] = useState({ client: '', project: '', scope: '', price: '', timeline: '' });
  const [biz, setBiz] = useState({ name: business.name || '', facts: Object.entries(business).filter(([k]) => k !== 'name').map(([k, v]) => `${k}: ${v}`).join('\n') });
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [result, setResult] = useState<TaskResult | null>(null);
  const [sentimentOut, setSentimentOut] = useState<string>('');
  const [audio, setAudio] = useState<{ url: string; r: VoiceoverResult } | null>(null);
  const [tr, setTr] = useState<TranscriptResult | null>(null);
  const [progress, setProgress] = useState<{ f: number; note: string } | null>(null);
  const [mediaAsk, setMediaAsk] = useState<{ size: string; model: string; run: () => void } | null>(null);
  const [voiceId, setVoiceId] = useState<string>(VOICES[0]);

  useEffect(() => {
    const off = engine.subscribe(setSt);
    void engine.assess();
    return () => { off(); abort.current?.abort(); void engine.release(); voice.current?.release(); captions.current?.release(); };
  }, [engine]);
  useEffect(() => () => { if (audio) URL.revokeObjectURL(audio.url); }, [audio]);

  const accentBtn: CSSProperties = { background: 'transparent', border: `1px solid ${accent}`, color: accent, borderRadius: 8, padding: '6px 12px', fontSize: 13, cursor: 'pointer' };
  const quietBtn: CSSProperties = { background: 'transparent', border: '1px solid rgba(255,255,255,0.25)', color: 'inherit', borderRadius: 8, padding: '6px 12px', fontSize: 13, cursor: 'pointer' };
  const Btn = ({ children, onClick, disabled, quiet, label }: { children: ReactNode; onClick: () => void; disabled?: boolean; quiet?: boolean; label?: string }) => (
    <button type="button" aria-label={label} onClick={onClick} disabled={disabled} style={{ ...(quiet ? quietBtn : accentBtn), opacity: disabled ? 0.5 : 1 }}>{children}</button>
  );

  const needsChoice = st.phase === 'needs-consent';
  const working = st.phase === 'downloading' || st.phase === 'loading';

  async function run() {
    setBusy(true); setNote(''); setResult(null); setSentimentOut('');
    abort.current = new AbortController();
    const o = { generator: engine.generator, signal: abort.current.signal };
    try {
      let r: TaskResult | null = null;
      if (task === 'summarize') r = await summarize(text, o);
      else if (task === 'classify') {
        const c = await classify(text, labels.split(',').map((x) => x.trim()).filter(Boolean), o);
        r = { value: c.value.label ? `${c.value.label}${c.value.confident ? '' : ' (best guess from keywords)'}` : 'No label fits', source: c.source, label: c.label, note: c.note };
      } else if (task === 'sentiment') {
        const s = await sentiment(text);
        setSentimentOut(`${s.value.label} (score ${s.value.compound.toFixed(2)}; positive ${Math.round(s.value.positive * 100)}%, neutral ${Math.round(s.value.neutral * 100)}%, negative ${Math.round(s.value.negative * 100)}%)`);
        r = { value: '', source: 'rules', label: s.label };
      } else if (task === 'copy') r = await draftMarketingCopy({ product: brief.product, audience: brief.audience, tone: brief.tone, goal: brief.goal, keyPoints: lines(brief.points) }, o);
      else if (task === 'proposal') r = await draftProposal({ client: prop.client, project: prop.project, scope: lines(prop.scope), price: prop.price, timeline: prop.timeline }, o);
      else if (task === 'report') {
        const data: Record<string, string> = {};
        for (const l of lines(biz.facts)) { const i = l.indexOf(':'); if (i > 0) data[l.slice(0, i).trim()] = l.slice(i + 1).trim(); }
        r = await draftBusinessReport(biz.name || 'Your business', data, o);
      }
      setResult(r);
    } catch (e) {
      setNote((e as Error).name === 'AbortError' ? 'Stopped.' : (e as Error).message);
    } finally { setBusy(false); abort.current = null; }
  }

  async function runVoice(consented = false) {
    setBusy(true); setNote(''); setMediaAsk(null);
    try {
      voice.current ??= new VoiceoverHelper();
      const r = await voice.current.speak(text, { voice: voiceId, consented, onProgress: (f, n) => setProgress({ f, note: n }) });
      setAudio((old) => { if (old) URL.revokeObjectURL(old.url); return { url: URL.createObjectURL(r.blob), r }; });
    } catch (e) {
      if (e instanceof DownloadConsentError) setMediaAsk({ size: e.sizeLabel, model: e.modelLabel, run: () => void runVoice(true) });
      else setNote((e as Error).message);
    } finally { setBusy(false); setProgress(null); }
  }

  async function runCaptions(file: File, consented = false) {
    setBusy(true); setNote(''); setMediaAsk(null); setTr(null);
    try {
      captions.current ??= new TranscriptHelper();
      setProgress({ f: 0.02, note: 'Reading the file on this device…' });
      const { samples, durationSec } = await decodeToMono16k(file);
      setTr(await captions.current.transcribe(samples, durationSec, { consented, onProgress: (f, n) => setProgress({ f, note: n }) }));
    } catch (e) {
      if (e instanceof DownloadConsentError) setMediaAsk({ size: e.sizeLabel, model: e.modelLabel, run: () => void runCaptions(file, true) });
      else setNote((e as Error).message);
    } finally { setBusy(false); setProgress(null); }
  }

  function stop() { abort.current?.abort(); engine.cancel(); voice.current?.cancel(); captions.current?.cancel(); }

  const bar = (f: number, label: string) => (
    <div style={{ marginTop: 8 }}>
      <div style={{ height: 6, borderRadius: 3, background: 'rgba(255,255,255,0.1)' }}><div style={{ width: `${Math.round(f * 100)}%`, height: 6, borderRadius: 3, background: accent }} /></div>
      <div style={{ fontSize: 12, opacity: 0.7, marginTop: 4 }}>{label} {Math.round(f * 100)}%</div>
    </div>
  );

  return (
    <section data-free-ai style={{ border: '1px solid rgba(255,255,255,0.12)', borderRadius: 12, padding: 14, fontSize: 13, display: 'flex', flexDirection: 'column', gap: 10 }}>
      <header>
        <strong style={{ fontSize: 14 }}>Free AI (on this device)</strong>
        <p style={{ margin: '4px 0 0', opacity: 0.7 }}>Works in your browser. Nothing is sent to a server and no credits are used. Drafts need a read-through before you use them.</p>
      </header>

      <div role="status" data-free-ai-status style={{ opacity: 0.85 }}>
        {st.phase === 'checking' && 'Checking this device…'}
        {st.phase === 'unsupported' && <>This device cannot run an on-device model: {st.message} The tasks below still work with built-in rules.</>}
        {st.phase === 'declined' && 'No model downloaded: the tasks use built-in rules.'}
        {st.phase === 'error' && <>The model could not start: {st.message} The tasks use built-in rules instead.</>}
        {st.phase === 'idle' && (st.model ? (st.cached ? <>{st.model.label} is stored on this device. <Btn onClick={() => void engine.start()}>Load it</Btn></> : 'Ready to check.') : 'Ready.')}
        {st.phase === 'ready' && <>{st.message} Replies are drafts from a small on-device model. <Btn quiet onClick={() => void engine.release()}>Release memory</Btn></>}
        {working && <>{st.message}{bar(st.progress, st.phase === 'downloading' ? 'Downloading' : 'Loading')}<div style={{ marginTop: 6 }}><Btn quiet onClick={() => engine.cancel()}>Cancel</Btn></div></>}
      </div>

      {needsChoice && st.consent && (
        <div data-free-ai-consent style={{ border: `1px solid ${accent}`, borderRadius: 8, padding: 10 }}>
          <div>{st.consent.message}</div>
          <div style={{ opacity: 0.7, marginTop: 4 }}>From: {st.consent.hosts.join(', ')}. Without it, the tasks use built-in rules and still work.</div>
          <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
            <Btn onClick={() => void engine.start(true)} disabled={!st.consent.quotaOk}>Download and use</Btn>
            <Btn quiet onClick={() => engine.decline()}>Not now, use built-in rules</Btn>
          </div>
        </div>
      )}

      <div role="tablist" style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        {TASKS.map((t) => (
          <button key={t.id} role="tab" aria-selected={task === t.id} type="button" onClick={() => { setTask(t.id); setResult(null); setNote(''); }}
            style={{ ...(task === t.id ? accentBtn : quietBtn), padding: '4px 10px' }}>{t.label}</button>
        ))}
      </div>

      {(task === 'summarize' || task === 'classify' || task === 'sentiment' || task === 'voiceover') && (
        <textarea aria-label="Text" style={{ ...field, minHeight: 90 }} value={text} onChange={(e) => setText(e.target.value)} placeholder={task === 'voiceover' ? 'The words to read aloud' : 'Paste the text here'} />
      )}
      {task === 'classify' && <input aria-label="Labels" style={field} value={labels} onChange={(e) => setLabels(e.target.value)} placeholder="Labels, separated by commas" />}
      {task === 'copy' && (
        <div style={{ display: 'grid', gap: 6 }}>
          <input aria-label="Product or offer" style={field} value={brief.product} onChange={(e) => setBrief({ ...brief, product: e.target.value })} placeholder="Product or offer" />
          <input aria-label="Audience" style={field} value={brief.audience} onChange={(e) => setBrief({ ...brief, audience: e.target.value })} placeholder="Who is it for?" />
          <input aria-label="Goal" style={field} value={brief.goal} onChange={(e) => setBrief({ ...brief, goal: e.target.value })} placeholder="What should they do? (book a call, buy, reply)" />
          <textarea aria-label="Key points" style={{ ...field, minHeight: 60 }} value={brief.points} onChange={(e) => setBrief({ ...brief, points: e.target.value })} placeholder="Key points, one per line" />
        </div>
      )}
      {task === 'proposal' && (
        <div style={{ display: 'grid', gap: 6 }}>
          <input aria-label="Client" style={field} value={prop.client} onChange={(e) => setProp({ ...prop, client: e.target.value })} placeholder="Client" />
          <input aria-label="Project" style={field} value={prop.project} onChange={(e) => setProp({ ...prop, project: e.target.value })} placeholder="Project" />
          <textarea aria-label="Scope" style={{ ...field, minHeight: 60 }} value={prop.scope} onChange={(e) => setProp({ ...prop, scope: e.target.value })} placeholder="Scope, one item per line" />
          <input aria-label="Price" style={field} value={prop.price} onChange={(e) => setProp({ ...prop, price: e.target.value })} placeholder="Price" />
          <input aria-label="Timeline" style={field} value={prop.timeline} onChange={(e) => setProp({ ...prop, timeline: e.target.value })} placeholder="Timeline" />
        </div>
      )}
      {task === 'report' && (
        <div style={{ display: 'grid', gap: 6 }}>
          <input aria-label="Business name" style={field} value={biz.name} onChange={(e) => setBiz({ ...biz, name: e.target.value })} placeholder="Business name" />
          <textarea aria-label="Business facts" style={{ ...field, minHeight: 90 }} value={biz.facts} onChange={(e) => setBiz({ ...biz, facts: e.target.value })} placeholder={'One fact per line, like:\nRevenue: 120000\nStaff: 4\nMain channels: email, search'} />
        </div>
      )}
      {task === 'voiceover' && (
        <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}>Voice
          <select aria-label="Voice" style={{ ...field, width: 'auto' }} value={voiceId} onChange={(e) => setVoiceId(e.target.value)}>{VOICES.map((v) => <option key={v} value={v}>{v}</option>)}</select>
        </label>
      )}
      {task === 'captions' && (
        <label style={{ display: 'grid', gap: 6 }}>Audio or video file (stays on this device)
          <input aria-label="Audio or video file" type="file" accept="audio/*,video/*" disabled={busy} onChange={(e) => { const f = e.target.files?.[0]; if (f) void runCaptions(f); }} />
        </label>
      )}

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {TEXT_TASKS.includes(task) && <Btn onClick={() => void run()} disabled={busy || working}>{busy ? 'Working…' : 'Make it'}</Btn>}
        {task === 'voiceover' && <Btn onClick={() => void runVoice()} disabled={busy || !text.trim()}>{busy ? 'Working…' : 'Make voiceover'}</Btn>}
        {busy && <Btn quiet onClick={stop}>Stop</Btn>}
      </div>

      {mediaAsk && (
        <div data-free-ai-media-consent style={{ border: `1px solid ${accent}`, borderRadius: 8, padding: 10 }}>
          Download {mediaAsk.model} ({mediaAsk.size}) from Hugging Face to this browser? It is kept on this device for next time.
          <div style={{ display: 'flex', gap: 8, marginTop: 8 }}><Btn onClick={mediaAsk.run}>Download and continue</Btn><Btn quiet onClick={() => setMediaAsk(null)}>Not now</Btn></div>
        </div>
      )}
      {progress && bar(progress.f, progress.note)}
      {note && <div role="alert" style={{ color: '#fca5a5' }}>{note}</div>}
      {note && task === 'voiceover' && note !== 'Cancelled.' && <div><Btn quiet onClick={() => previewWithBrowserVoice(text)}>Hear a preview with the browser voice (cannot be saved)</Btn></div>}

      {(result || sentimentOut) && (
        <div data-free-ai-result style={{ border: '1px solid rgba(255,255,255,0.12)', borderRadius: 8, padding: 10 }}>
          {sentimentOut ? <div>{sentimentOut}</div> : <pre style={{ whiteSpace: 'pre-wrap', margin: 0, font: 'inherit' }}>{result?.value}</pre>}
          <div data-free-ai-label style={{ marginTop: 8, fontSize: 12, opacity: 0.75 }}>{result?.label ?? DRAFT_LABEL}{result?.note ? ` ${result.note}` : ''}</div>
          {!!result?.value && (
            <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
              <Btn quiet onClick={() => void navigator.clipboard?.writeText(`${result.value}\n\n${result.label}`)}>Copy</Btn>
              <Btn quiet onClick={() => download('draft.txt', `${result.value}\n\n${result.label}\n`)}>Download .txt</Btn>
            </div>
          )}
        </div>
      )}
      {audio && (
        <div data-free-ai-audio>
          <audio controls src={audio.url} style={{ width: '100%' }} />
          <div style={{ marginTop: 6 }}><Btn quiet onClick={() => download('voiceover.wav', audio.r.blob)}>Download .wav</Btn> <span style={{ opacity: 0.7 }}>{audio.r.durationSec.toFixed(1)} s, voice {audio.r.voice}</span></div>
        </div>
      )}
      {tr && (
        <div data-free-ai-transcript>
          <pre style={{ whiteSpace: 'pre-wrap', margin: 0, font: 'inherit', maxHeight: 160, overflow: 'auto' }}>{tr.text || '(no speech found)'}</pre>
          {tr.approximateTimes && <div style={{ fontSize: 12, opacity: 0.75, marginTop: 4 }}>The model gave no word times, so caption times are spread evenly and are approximate.</div>}
          <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
            <Btn quiet onClick={() => download('captions.srt', tr.srt, 'application/x-subrip')}>Download .srt</Btn>
            <Btn quiet onClick={() => download('captions.vtt', tr.vtt, 'text/vtt')}>Download .vtt</Btn>
          </div>
        </div>
      )}
    </section>
  );
}

export default FreeAiPanel;
