// [remix] The Timeline Editor's workflow bar (TLN rows): Simple / Advanced mode, Undo / Redo, scene boundaries, word and phrase markers,
// scene lock, Regenerate narration, preview of a scene and of the whole composition, and the eight simple-mode steps. Every control acts on the
// live timeline (through the host actions in timeline-host-actions.ts) and what it does is visible on the lanes and in the exported file.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Clip, Timeline } from '@cinegen/types/timeline';
import { clipEndTime } from '@cinegen/types/timeline';
import type { Asset } from '@cinegen/types/project';
import { TL_EVENTS } from './timeline-host-actions';
// @ts-expect-error plain JS registry of voice engines
import { FREE_PROVIDER_IDS, providerLabel, providerLanguages, languageName, voicesFor } from '../../../lib/editor/agent/speechRegistry.js';
// @ts-expect-error plain JS list of narration modes
import { MODES } from '../../../lib/editor/agent/speechModes.js';

export type UiMode = 'simple' | 'advanced';
export const UI_MODE_KEY = 'remix.timeline.uiMode';
export const loadUiMode = (): UiMode => { try { return localStorage.getItem(UI_MODE_KEY) === 'simple' ? 'simple' : 'advanced'; } catch { return 'advanced'; } };

interface Props {
  timeline: Timeline;
  assets: Asset[];
  selectedClipIds: Set<string>;
  currentTime: number;
  isPlaying: boolean;
  sequenceDuration: number;
  seek: (t: number) => void;
  play: () => void;
  pause: () => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  mode: UiMode;
  onModeChange: (m: UiMode) => void;
  wordMarkers: boolean;
  phraseMarkers: boolean;
  onWordMarkers: (v: boolean) => void;
  onPhraseMarkers: (v: boolean) => void;
  onSetTimeline: (tl: Timeline) => void;
  onOpenExport: () => void;
  exportDone: boolean;
}

const kindOf = (tl: Timeline, c: Clip) => tl.tracks.find((t) => t.id === c.trackId)?.kind;
type Preview = { kind: 'scene' | 'composition'; start: number; end: number; label: string } | null;
const SCENE_RX = /^Scene \d+$/;

export function TimelineWorkflowBar(p: Props) {
  const { timeline, selectedClipIds, currentTime, isPlaying, sequenceDuration, seek, play, pause } = p;
  const [status, setStatus] = useState<Record<string, { text: string; busy?: boolean; done?: boolean; error?: boolean }>>({});
  const [preview, setPreview] = useState<Preview>(null);
  const [previewedSimple, setPreviewedSimple] = useState(false);
  const [narration, setNarration] = useState<{ mode: string; provider: string; language: string; voice: string }>({ mode: 'add', provider: 'piper', language: 'en', voice: '' });
  const [modeChosen, setModeChosen] = useState(false);
  const [voiceChosen, setVoiceChosen] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const on = (e: Event) => { const d = (e as CustomEvent).detail as { id: string; text: string; busy?: boolean; done?: boolean; error?: boolean }; setStatus((s) => ({ ...s, [d.id]: { text: d.text, busy: d.busy, done: d.done, error: d.error } })); };
    const onSeek = (e: Event) => { const t = Number((e as CustomEvent).detail?.time); if (Number.isFinite(t)) seek(t); };
    window.addEventListener(TL_EVENTS.status, on);
    window.addEventListener('remix:tl-seek', onSeek);
    return () => { window.removeEventListener(TL_EVENTS.status, on); window.removeEventListener('remix:tl-seek', onSeek); };
  }, [seek]);

  const videos = useMemo(() => timeline.clips.filter((c) => kindOf(timeline, c) === 'video').sort((a, b) => a.startTime - b.startTime), [timeline]);
  const speech = useMemo(() => timeline.clips.filter((c) => c.tts), [timeline.clips]);
  const sceneMarks = useMemo(() => (timeline.markers ?? []).filter((m) => SCENE_RX.test(m.label ?? '')).sort((a, b) => a.time - b.time), [timeline.markers]);
  const selected = useMemo(() => timeline.clips.filter((c) => selectedClipIds.has(c.id)), [timeline.clips, selectedClipIds]);
  const selectedSpeech = selected.find((c) => c.tts);
  const selectedScenes = selected.filter((c) => kindOf(timeline, c) === 'video');
  const sceneAtPlayhead = videos.find((c) => currentTime >= c.startTime && currentTime < clipEndTime(c));
  const sceneTarget = selectedScenes[0] ?? sceneAtPlayhead;
  const allLocked = selectedScenes.length > 0 && selectedScenes.every((c) => c.sceneLocked);

  // A scene preview or composition preview stops by itself at its end.
  useEffect(() => {
    if (!preview) return;
    if (currentTime >= preview.end - 0.04 || (!isPlaying && currentTime > preview.start + 0.2)) {
      pause();
      setStatus((s) => ({ ...s, preview: { text: `${preview.kind === 'scene' ? 'Scene' : 'Composition'} preview finished at ${currentTime.toFixed(1)} s.`, done: true } }));
      setPreview(null);
      if (preview.kind === 'composition') setPreviewedSimple(true);
    }
  }, [currentTime, isPlaying, preview, pause]);

  const startPreview = useCallback((kind: 'scene' | 'composition') => {
    if (kind === 'scene') {
      if (!sceneTarget) { setStatus((s) => ({ ...s, preview: { text: 'Select a scene (a picture clip) or put the playhead inside one.', error: true } })); return; }
      const start = sceneTarget.startTime, end = clipEndTime(sceneTarget);
      setPreview({ kind, start, end, label: sceneTarget.name }); seek(start);
      setStatus((s) => ({ ...s, preview: { text: `Previewing the scene "${sceneTarget.name}" (${start.toFixed(1)} to ${end.toFixed(1)} s).`, busy: true } }));
    } else {
      const end = Math.max(0.1, sequenceDuration);
      setPreview({ kind, start: 0, end, label: 'composition' }); seek(0);
      setStatus((s) => ({ ...s, preview: { text: `Previewing the whole composition (0 to ${end.toFixed(1)} s).`, busy: true } }));
    }
    setTimeout(() => play(), 60);
  }, [sceneTarget, sequenceDuration, seek, play]);

  const toggleSceneLock = useCallback(() => {
    if (!selectedScenes.length) { setStatus((s) => ({ ...s, lock: { text: 'Select a scene first.', error: true } })); return; }
    const lock = !allLocked; const ids = new Set(selectedScenes.map((c) => c.id));
    p.onSetTimeline({ ...timeline, clips: timeline.clips.map((c) => (ids.has(c.id) ? { ...c, sceneLocked: lock } : c)) });
    setStatus((s) => ({ ...s, lock: { text: lock ? `${ids.size} scene${ids.size === 1 ? '' : 's'} locked: not moved, trimmed, split or lengthened.` : 'Scene unlocked.', done: true } }));
  }, [selectedScenes, allLocked, timeline, p]);

  const st = (id: string) => status[id];
  const providers: string[] = FREE_PROVIDER_IDS;
  const languages: string[] = providerLanguages(narration.provider) ?? ['en'];
  const voices: Array<[string, string]> = useMemo(() => { try { return (voicesFor(narration.provider, narration.language) ?? []) as Array<[string, string]>; } catch { return []; } }, [narration.provider, narration.language]);

  const dispatchEv = (name: string, detail?: unknown) => window.dispatchEvent(new CustomEvent(name, { detail }));
  const steps = [
    { id: 'video', label: 'Select video', done: videos.length > 0 },
    { id: 'analyze', label: 'Analyze', done: sceneMarks.length > 0 },
    { id: 'mode', label: 'Narration mode', done: modeChosen },
    { id: 'voice', label: 'Language and voice', done: voiceChosen },
    { id: 'generate', label: 'Generate', done: speech.length > 0 },
    { id: 'sync', label: 'Synchronize', done: !!st('sync')?.done },
    { id: 'preview', label: 'Preview', done: previewedSimple },
    { id: 'render', label: 'Render', done: p.exportDone },
  ];

  return (
    <div className="tl-workflow" data-testid="tl-workflow-bar" data-mode={p.mode}>
      <div className="tl-workflow__row">
        <div className="tl-workflow__seg" role="group" aria-label="Editor mode">
          <button type="button" data-testid="tl-mode-simple" aria-pressed={p.mode === 'simple'} className={p.mode === 'simple' ? 'is-on' : ''} onClick={() => p.onModeChange('simple')} title="Simple mode: eight steps from the video to the finished file">Simple</button>
          <button type="button" data-testid="tl-mode-advanced" aria-pressed={p.mode === 'advanced'} className={p.mode === 'advanced' ? 'is-on' : ''} onClick={() => p.onModeChange('advanced')} title="Advanced mode: every lane and tool">Advanced</button>
        </div>
        <button type="button" data-testid="tl-undo" disabled={!p.canUndo} onClick={p.onUndo} title="Undo the last timeline change (Ctrl+Z)">Undo</button>
        <button type="button" data-testid="tl-redo" disabled={!p.canRedo} onClick={p.onRedo} title="Redo (Ctrl+Shift+Z)">Redo</button>
        <span className="tl-workflow__adv">
          <button type="button" data-testid="tl-detect-scenes" onClick={() => dispatchEv(TL_EVENTS.detectScenes)} title="Find the scene cuts in the video and mark them on the ruler">Scene boundaries</button>
          <button type="button" data-testid="tl-word-markers" aria-pressed={p.wordMarkers} className={p.wordMarkers ? 'is-on' : ''} onClick={() => p.onWordMarkers(!p.wordMarkers)} title="Show where each spoken word starts on the narration clips">Word markers</button>
          <button type="button" data-testid="tl-phrase-markers" aria-pressed={p.phraseMarkers} className={p.phraseMarkers ? 'is-on' : ''} onClick={() => p.onPhraseMarkers(!p.phraseMarkers)} title="Show where each phrase starts on the narration clips">Phrase markers</button>
          <button type="button" data-testid="tl-scene-lock" aria-pressed={allLocked} className={allLocked ? 'is-on' : ''} onClick={toggleSceneLock} title="Lock the selected scene: it cannot be moved, trimmed, split or lengthened">{allLocked ? 'Unlock scene' : 'Lock scene'}</button>
          <button type="button" data-testid="tl-regenerate" disabled={!selectedSpeech} onClick={() => selectedSpeech && dispatchEv(TL_EVENTS.regenerate, { clipId: selectedSpeech.id })} title="Open the voice window with the selected narration and replace it in place">Regenerate narration</button>
          <button type="button" data-testid="tl-captions" disabled={!selectedSpeech} onClick={() => selectedSpeech && dispatchEv(TL_EVENTS.captions, { clipId: selectedSpeech.id })} title="Make captions for the selected narration from its word timing">Captions from narration</button>
          <button type="button" data-testid="tl-preview-scene" onClick={() => startPreview('scene')} title="Play only the selected scene">Preview scene</button>
          <button type="button" data-testid="tl-preview-composition" onClick={() => startPreview('composition')} title="Play the whole composition from the start">Preview composition</button>
        </span>
      </div>
      <div className="tl-workflow__status" role="status" data-testid="tl-status" data-preview={preview?.kind ?? 'idle'}>
        {['video', 'detect', 'sync', 'lock', 'regenerate', 'added', 'captions', 'preview'].map((k) => (st(k) ? <span key={k} data-status={k} data-state={st(k).error ? 'error' : st(k).busy ? 'busy' : 'done'}>{st(k).text}</span> : null))}
      </div>
      {p.mode === 'simple' && (
        <ol className="tl-simple" data-testid="tl-simple-steps">
          <li data-step="video" data-done={steps[0].done}>
            <span>1. Select video</span>
            <input ref={fileRef} type="file" accept="video/*" hidden data-testid="tl-simple-file" onChange={(e) => { const f = Array.from(e.target.files ?? []); if (f.length) dispatchEv(TL_EVENTS.addVideo, { files: f }); e.currentTarget.value = ''; }} />
            <button type="button" data-testid="tl-simple-select-video" onClick={() => fileRef.current?.click()}>Choose a video</button>
          </li>
          <li data-step="analyze" data-done={steps[1].done}>
            <span>2. Analyze</span>
            <button type="button" data-testid="tl-simple-analyze" disabled={!videos.length} onClick={() => dispatchEv(TL_EVENTS.detectScenes)}>Find the scenes</button>
            <small data-testid="tl-simple-scenes">{sceneMarks.length ? `${sceneMarks.length} scene${sceneMarks.length === 1 ? '' : 's'}` : ''}</small>
          </li>
          <li data-step="mode" data-done={steps[2].done}>
            <span>3. Narration mode</span>
            <select data-testid="tl-simple-mode" value={narration.mode} onChange={(e) => { setNarration((n) => ({ ...n, mode: e.target.value })); setModeChosen(true); }}>
              {(MODES as Array<{ id: string; label: string }>).filter((m) => ['add', 'video', 'scenes', 'speakers', 'hybrid', 'bookends'].includes(m.id)).map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
            </select>
            <button type="button" data-testid="tl-simple-mode-ok" onClick={() => setModeChosen(true)}>Use this mode</button>
          </li>
          <li data-step="voice" data-done={steps[3].done}>
            <span>4. Language and voice</span>
            <select data-testid="tl-simple-provider" value={narration.provider} onChange={(e) => setNarration((n) => ({ ...n, provider: e.target.value, language: 'en', voice: '' }))}>
              {providers.map((id) => <option key={id} value={id}>{providerLabel(id)}</option>)}
            </select>
            <select data-testid="tl-simple-language" value={narration.language} onChange={(e) => setNarration((n) => ({ ...n, language: e.target.value, voice: '' }))}>
              {languages.map((l) => <option key={l} value={l}>{languageName(l)}</option>)}
            </select>
            <select data-testid="tl-simple-voice" value={narration.voice} onChange={(e) => { setNarration((n) => ({ ...n, voice: e.target.value })); setVoiceChosen(true); }}>
              <option value="">Default voice</option>
              {voices.map(([id, label]) => <option key={id} value={id}>{label || id}</option>)}
            </select>
            <button type="button" data-testid="tl-simple-voice-ok" onClick={() => setVoiceChosen(true)}>Use this voice</button>
          </li>
          <li data-step="generate" data-done={steps[4].done}>
            <span>5. Generate</span>
            <button type="button" data-testid="tl-simple-generate" onClick={() => dispatchEv(TL_EVENTS.openSpeech, { text: '', preset: { mode: narration.mode, provider: narration.provider, language: narration.language, ...(narration.voice ? { voice: narration.voice } : {}) } })}>Write and voice the narration</button>
            <small data-testid="tl-simple-lines">{speech.length ? `${speech.length} narration clip${speech.length === 1 ? '' : 's'} on the timeline` : ''}</small>
          </li>
          <li data-step="sync" data-done={steps[5].done}>
            <span>6. Synchronize</span>
            <button type="button" data-testid="tl-simple-sync" disabled={!speech.length} onClick={() => dispatchEv(TL_EVENTS.autoSync)}>AutoSync to the scenes</button>
          </li>
          <li data-step="preview" data-done={steps[6].done}>
            <span>7. Preview</span>
            <button type="button" data-testid="tl-simple-preview" disabled={!videos.length} onClick={() => startPreview('composition')}>Play the result</button>
          </li>
          <li data-step="render" data-done={steps[7].done}>
            <span>8. Render</span>
            <button type="button" data-testid="tl-simple-render" disabled={!videos.length} onClick={p.onOpenExport}>Go to Export</button>
          </li>
        </ol>
      )}
    </div>
  );
}
