// [remix] Host-only timeline behaviour (desktop-file drop, Library drag and drop, Alt-drag rate stretch, Smart Speech, Template Generator,
// Personalization hub) kept out of timeline-editor.tsx so that file stays close to the vendored CineGen copy (see timeline-parity.test.ts).
import { useCallback, useEffect, useRef, type MutableRefObject, type RefObject } from 'react';
import type { Timeline, Clip } from '@cinegen/types/timeline';
import { clipEffectiveDuration, clipEndTime } from '@cinegen/types/timeline';
import type { Asset } from '@cinegen/types/project';
import { generateId } from '@cinegen/lib/utils/ids';
import { addClipToTrack, addTrack } from '@cinegen/lib/editor/timeline-operations';
import { createOverlay } from '@cinegen/lib/overlays/overlays';
import type { OverlayClip } from '@cinegen/types/workspace';
import { decodeLibraryDrag, hasLibraryDrag, LIBRARY_DND, type LibraryDrag, type LibraryDropCtx } from '@cinegen/lib/occ/library-dnd';
import { applyComposition, type Composition } from '@cinegen/lib/occ/template-composition';
import { openSmartSpeech, OPEN_SPEECH_EVENT } from '@cinegen/lib/occ/smart-speech';
import { persistLocalMedia } from '@cinegen/adapters/local-media-restore';
// @ts-expect-error plain JS: where Smart Speech fits the line (selected clip, playhead, voiceover windows)
import { resolveSpeechTarget } from '../../../lib/editor/agent/speechTarget.js';
// @ts-expect-error plain JS
import { planRipple } from '../../../lib/editor/agent/speechRipple.js';
// @ts-expect-error plain JS fit planner
import { fitAfterInsert } from '../../../lib/editor/agent/speechFit.js';
import { planHold, loopClips, freezeClip, retargetTransitionsToHeldEnd, lastLoopPictureId, applyRippleToTimeline, type HoldKind } from '@cinegen/lib/occ/speech-hold';
import { captureFrame } from '@cinegen/lib/occ/freeze-frame';
import { QA_AFTER_ADD_EVENT } from './timeline-qa-dialog';
import { extractWaveformPeaks } from '@cinegen/lib/editor/waveform';
import { planAutoSync, applyAutoSync, captionsFromSpeech } from '@cinegen/lib/editor/auto-sync';
import type { SmartSpeechPreset } from '@cinegen/lib/occ/smart-speech';
import { analyzeTimelineClip } from '../../../features/personalization/shared/personalization/localAI/analysis/timelineAnalyze';
import { analysisStore } from '../../../features/personalization/shared/personalization/localAI/analysis/indexCache';

/** Window events of the Timeline Editor's workflow bar (timeline-workflow-bar.tsx); the handlers below do the work on the live timeline. */
export const TL_EVENTS = { addVideo: 'remix:tl-add-video', detectScenes: 'remix:tl-detect-scenes', regenerate: 'remix:tl-regenerate', autoSync: 'remix:tl-auto-sync', captions: 'remix:tl-captions', status: 'remix:tl-status', openSpeech: 'remix:tl-open-speech' } as const;
export const tlStatus = (id: string, text: string, extra?: Record<string, unknown>) => window.dispatchEvent(new CustomEvent(TL_EVENTS.status, { detail: { id, text, ...extra } }));


type Dispatch = (action: any) => void; // the workspace reducer's dispatch (actions are checked at the call sites' reducer)

/** Alt-drag edge = OpenChatCut rate stretch: speed + start change, source span stays; keyframes/fades rescale with the new length. */
export function rateStretchTimeline(tl: Timeline, clipId: string, speed: number, startTime: number): Timeline | null {
  const clip = tl.clips.find((c) => c.id === clipId);
  if (!clip) return null;
  const oldEff = clipEffectiveDuration(clip);
  const sp = Math.max(0.1, Math.min(8, speed));
  const newEff = (clip.duration - clip.trimStart - clip.trimEnd) / sp;
  const ratio = oldEff > 0 ? newEff / oldEff : 1;
  const linked = new Set([clipId, ...(clip.linkedClipIds ?? [])]);
  const delta = startTime - clip.startTime;
  return {
    ...tl,
    clips: tl.clips.map((c) => {
      if (!linked.has(c.id)) return c;
      const r = c.id === clipId ? ratio : (clipEffectiveDuration(c) > 0 ? (((c.duration - c.trimStart - c.trimEnd) / sp) / clipEffectiveDuration(c)) : 1);
      return {
        ...c,
        speed: sp,
        startTime: Math.max(0, c.startTime + delta),
        keyframes: (c.keyframes ?? []).map((k) => ({ ...k, time: k.time * r })),
        fadeIn: c.fadeIn !== undefined ? c.fadeIn * r : undefined,
        fadeOut: c.fadeOut !== undefined ? c.fadeOut * r : undefined,
      };
    }),
  };
}

interface HostActionDeps {
  dispatch: Dispatch;
  setTimeline: (timeline: Timeline) => void;
  timelineRef: MutableRefObject<Timeline>;
  assetsRef: MutableRefObject<Asset[]>;
  pxPerSecondRef: MutableRefObject<number>;
  currentTimeRef: MutableRefObject<number>;
  selectedClipIdsRef?: MutableRefObject<Set<string>>;
  currentTime: number;
  assets: Asset[];
  handleDropAsset: (trackId: string, assetId: string, startTime: number) => void;
  overlays?: OverlayClip[];
  selectedClipIds?: string[];
}

/** The editor's host-only handlers; returns what timeline-editor.tsx wires into its JSX. */
export function useHostTimelineActions(d: HostActionDeps) {
  const { dispatch, setTimeline, timelineRef, assetsRef, pxPerSecondRef, currentTimeRef, selectedClipIdsRef, currentTime, assets, handleDropAsset } = d;
  const overlaysRef = useRef<OverlayClip[]>(d.overlays ?? []);
  overlaysRef.current = d.overlays ?? [];
  const selectedRef = useRef<string[]>(d.selectedClipIds ?? []);
  selectedRef.current = d.selectedClipIds ?? [];

  /** Imports files through the media pool, then places them one after another from `time` (on `trackId`, else the first free track of their kind). */
  const placeFiles = useCallback(async (files: File[], trackIdIn: string | undefined, timeIn: number) => {
    let trackId = trackIdIn; let time = timeIn;
    const imported = await new Promise<Asset[]>((resolve) => {
      window.dispatchEvent(new CustomEvent('remix:import-files', { detail: { files, resolve } }));
      setTimeout(() => resolve([]), 60_000);
    });
    for (const asset of imported) {
      // wait until the new asset reaches this editor's state
      for (let i = 0; i < 60 && !assetsRef.current.some((a) => a.id === asset.id); i += 1) await new Promise((r) => setTimeout(r, 50));
      const tl = timelineRef.current;
      const wantKind = asset.type === 'audio' ? 'audio' : 'video';
      const track = tl.tracks.find((t) => t.id === trackId && !t.locked) ?? tl.tracks.find((t) => t.kind === wantKind && !t.locked);
      if (!track) continue;
      handleDropAsset(track.id, asset.id, time);
      time += asset.duration && asset.duration > 0 ? asset.duration : 5;
      trackId = track.id;
    }
  }, [handleDropAsset, assetsRef, timelineRef]);

  // Files dragged in from the desktop: import through the media pool, then place at the drop position.
  const handleDesktopFilesDrop = useCallback((e: React.DragEvent) => {
    const files = Array.from(e.dataTransfer.files).filter((f) => /^(video|audio|image)\//.test(f.type));
    e.preventDefault(); e.stopPropagation();
    if (files.length === 0) return;
    const target = e.target as Element;
    const trackEl = target.closest?.('.track-row[data-track-id]') as HTMLElement | null;
    const clipsEl = trackEl?.querySelector('.track-row__clips') as HTMLElement | null;
    const time = clipsEl ? Math.max(0, (e.clientX - clipsEl.getBoundingClientRect().left) / pxPerSecondRef.current) : currentTimeRef.current;
    const trackId = trackEl?.getAttribute('data-track-id') ?? undefined;
    void placeFiles(files, trackId, time);
  }, [placeFiles, pxPerSecondRef, currentTimeRef]);

  const handleRateStretch = useCallback((clipId: string, speed: number, startTime: number) => {
    const next = rateStretchTimeline(timelineRef.current, clipId, speed, startTime);
    if (next) setTimeline(next);
  }, [setTimeline, timelineRef]);

  type RippleTarget = { rippleClipId?: string };
  /**
   * Makes the picture clip longer by `extendSec` and pushes everything after it later: clips on every track, on-screen layers (overlays) and their cues.
   * Transitions follow their clips (they name them), and caption words follow the audio clips they are made from. Returns the new timeline and the layer changes; nothing is applied here.
   */
  const rippleTimeline = useCallback((tl: Timeline, target: RippleTarget | undefined, extendSec: number | undefined, held = false) => {
    if (!target?.rippleClipId || !(Number(extendSec) > 0)) return null;
    const clip = tl.clips.find((c) => c.id === target.rippleClipId);
    if (!clip) return null;
    const items = [
      ...tl.clips.filter((c) => c.id !== clip.id).map((c) => ({ id: c.id, kind: 'clip' as const, startSec: c.startTime, endSec: clipEndTime(c) })),
      ...overlaysRef.current.map((o) => ({ id: o.id, kind: 'overlay' as const, startSec: o.start, endSec: o.end })),
    ];
    const plan = planRipple({ fps: 30, scenes: [{ id: clip.id, startSec: clip.startTime, endSec: clipEndTime(clip) }], sceneId: clip.id, extendSec, items }) as { updates: Array<{ id: string; kind: string; startSec: number; endSec?: number }>; extendSec: number };
    if (!(plan.extendSec > 0)) return null;
    const timeline = applyRippleToTimeline(tl, clip, plan.updates, plan.extendSec, held);
    return { timeline, overlayUpdates: plan.updates.filter((u) => u.kind === 'overlay'), extendSec: plan.extendSec as number };
  }, []);

  // Smart Speech (classic editor's modal): generated audio -> asset + audio clip at the playhead, settings kept on the clip
  const handleOpenSpeech = useCallback((text?: unknown, preset?: SmartSpeechPreset & { replaceClipId?: string }) => { // also used as a click handler, so the argument may be an event
    const replaceId = preset && typeof preset === 'object' && 'replaceClipId' in preset ? preset.replaceClipId : undefined;
    openSmartSpeech({
      clips: () => timelineRef.current.clips,
      holdPicture: true,
      // Pictures the person already has in the media pool; one is shown for the extra seconds only if they pick it in the Fit panel (picking is the approval)
      approvedImagery: () => assetsRef.current.filter((a) => a.type === 'image' && a.url && !/\(last frame\)$/.test(a.name ?? '')).map((a) => ({ id: a.id, name: a.name ?? 'Picture', url: a.url })),
      target: () => ({ startSec: currentTimeRef.current, videoSec: Math.max(0, ...timelineRef.current.clips.map((c) => clipEndTime(c))) }),
      scenes: () => {
        const tl = timelineRef.current;
        const kindOf = (id: string) => tl.tracks.find((t) => t.id === id)?.kind;
        const visual = tl.clips.filter((c) => kindOf(c.trackId) === 'video').map((c) => ({ id: c.id, name: c.name, startSec: c.startTime, endSec: clipEndTime(c) }));
        const titles = overlaysRef.current.filter((o) => o.type === 'overlay-text').map((o) => {
          const addon = (o.addon ?? {}) as { text?: string };
          return { startSec: o.start, endSec: o.end, text: String(addon.text ?? o.text ?? '').replace(/\{\{[^}]*\}\}/g, '').trim() };
        }).filter((o) => o.text && o.text !== 'Enter Text Here');
        return { scenes: visual, titles, duration: Math.max(1, ...tl.clips.map((c) => clipEndTime(c))) };
      },
      analysisSource: () => {
        const tl = timelineRef.current;
        const videos = tl.clips.filter((c) => tl.tracks.find((t) => t.id === c.trackId)?.kind === 'video');
        const chosen = videos.find((c) => selectedRef.current.includes(c.id)) ?? videos[0];
        const asset = chosen && assetsRef.current.find((a) => a.id === chosen.assetId);
        if (!chosen || !asset?.url || asset.type === 'image') return null;
        const titles = overlaysRef.current.filter((o) => o.type === 'overlay-text').map((o) => {
          const addon = (o.addon ?? {}) as { text?: string };
          return { startSec: o.start, endSec: o.end, text: String(addon.text ?? o.text ?? '').replace(/\{\{[^}]*\}\}/g, '').trim() };
        }).filter((o) => o.text && o.text !== 'Enter Text Here');
        const others = videos.filter((c) => c.id !== chosen.id).map((c) => ({ id: c.id, name: c.name, startSec: c.startTime, endSec: clipEndTime(c) }));
        return { url: asset.url, clip: { id: chosen.id, name: chosen.name, startTime: chosen.startTime, duration: chosen.duration, trimStart: chosen.trimStart ?? 0, speed: chosen.speed }, others, titles, duration: Math.max(1, ...tl.clips.map((c) => clipEndTime(c))) };
      },
      sourceVideo: () => {
        const tl = timelineRef.current;
        const videos = tl.clips.filter((c) => tl.tracks.find((t) => t.id === c.trackId)?.kind === 'video');
        const chosen = videos.find((c) => selectedRef.current.includes(c.id)) ?? videos[0];
        const asset = chosen && assetsRef.current.find((a) => a.id === chosen.assetId);
        return asset?.url ? { url: asset.url, name: asset.name } : null;
      },
      setOriginalVolume: (volume) => {
        const tl = timelineRef.current;
        // the video's own sound: the picture clips, and the sound clips that came with them (a video dropped on the timeline brings a linked "(audio)" clip on an audio track)
        const kindOf = (c: Clip) => tl.tracks.find((t) => t.id === c.trackId)?.kind;
        const videoIds = new Set(tl.clips.filter((c) => kindOf(c) === 'video').map((c) => c.id));
        const isOriginalSound = (c: Clip) => kindOf(c) === 'audio' && !(c as { tts?: unknown }).tts && ((c.linkedClipIds ?? []).some((id) => videoIds.has(id)) || tl.clips.some((v) => videoIds.has(v.id) && (v.linkedClipIds ?? []).includes(c.id)));
        setTimeline({ ...tl, clips: tl.clips.map((c) => (kindOf(c) === 'video' || isOriginalSound(c) ? { ...c, volume } : c)) });
      },
      addImages: (images) => {
        const tl = timelineRef.current;
        const total = Math.max(10, ...tl.clips.map((c) => clipEndTime(c)));
        for (const img of images) {
          const o = createOverlay('overlay-image', img.startSec, total);
          const addon = (o.addon ?? {}) as Record<string, unknown>;
          dispatch({ type: 'ADD_OVERLAY', overlay: { ...o, name: `Image: ${String(img.alt ?? img.kind).slice(0, 30)}`, start: img.startSec, end: Math.max(img.startSec + 0.8, img.endSec), addon: { ...addon, src: img.imageUrl, title: img.alt ?? '', geometry: { left: 60, top: 8, width: 36, height: 46 } }, spokenCue: { source: img.source ?? 'estimated', kind: img.kind } } });
        }
        return images.some((i) => i.source === 'estimated') ? 'Picture timing is estimated: the words were not timed by a speech recognizer.' : '';
      },
      // Room for the line: the selected clip(s) start-end, else the playhead to the next voiceover or the end of the sequence (which grows).
      // This editor does not trim the audio it adds, so the window is told it cannot.
      getTarget: () => {
        const tl = timelineRef.current;
        const videoSec = tl.clips.reduce((m, c) => Math.max(m, clipEndTime(c)), 0);
        const sel = tl.clips.filter((c) => selectedClipIdsRef?.current.has(c.id) && !(c as { tts?: unknown }).tts);
        const selection = sel.length ? { startSec: Math.min(...sel.map((c) => c.startTime)), endSec: Math.max(...sel.map(clipEndTime)), label: sel.length === 1 ? `clip "${sel[0].name ?? ''}"` : `${sel.length} clips` } : null;
        const voiceovers = tl.clips.filter((c) => (c as { tts?: unknown }).tts).map((c) => ({ startSec: c.startTime, endSec: clipEndTime(c) }));
        // A selected still picture can be held longer without inventing footage, so the host can ripple what follows it (rippleTimeline above).
        // A selected video clip cannot (it would have to be frozen or looped), so those keep the older rule: the video grows only at its end.
        // A selected video clip can now be held (last frame) or looped (plays again): the extra seconds become clips after it (speech-hold.ts).
        // (a video clip is usually selected together with its linked sound clip: the picture clip is the scene)
        const pics = sel.filter((c) => tl.tracks.find((t) => t.id === c.trackId)?.kind === 'video');
        const stillScene = pics.length === 1 && ['image', 'video'].includes(assetsRef.current.find((a) => a.id === pics[0].assetId)?.type ?? '');
        // TLN-030: a locked scene is never lengthened (the window opens with "Lock this scene's length" ticked)
        const ph = currentTimeRef.current;
        const sceneLocked = tl.clips.some((c) => c.sceneLocked && (sel.some((x) => x.id === c.id) || (ph >= c.startTime && ph < clipEndTime(c))));
        // the closing fade of the selected scene: the line may be asked to end before it starts, and the fade shortened when that makes the line fit (never removed)
        const fades = stillScene ? (tl.transitions ?? []).filter((t) => t.clipAId === pics[0].id && t.type === 'fadeToBlack' && t.duration > 0.2) : [];
        const clipFadeSec = stillScene ? Number(pics[0].fadeOut) || 0 : 0; // the Fade > Out box of the clip inspector
        const transitionOutSec = Math.max(clipFadeSec > 0.2 ? clipFadeSec : 0, fades.reduce((m, t) => Math.max(m, t.duration), 0));
        return { ...resolveSpeechTarget({ videoSec, playheadSec: currentTimeRef.current, selection, voiceovers, canRipple: stillScene }), canTrim: false, rippleClipId: stillScene ? pics[0].id : undefined, ...(transitionOutSec > 0 ? { transitionOutSec, transitionKind: 'fade out', transitionIds: fades.map((t) => t.id), ...(clipFadeSec > 0.2 ? { fadeClipId: pics[0].id } : {}) } : {}), ...(sceneLocked ? { locked: true } : {}) };
      },
      add: async ({ url, duration, tts, name, startSec, target, fit, volume }) => {
        // where the line goes: an explicit start (modes), else where the window fitted it, else the playhead
        const at = Number.isFinite(startSec) ? Math.max(0, startSec as number) : Number.isFinite(target?.startSec) ? (target as { startSec: number }).startSec : currentTime;
        // TLN-018: the narration is drawn as a waveform on its clip (the peaks of the file itself, read here once)
        const peaks = await extractWaveformPeaks(url, 600).catch(() => [] as number[]);
        const asset: Asset = { id: generateId(), name, type: 'audio', url, duration, createdAt: new Date().toISOString(), ...(peaks.length ? { metadata: { waveform: peaks.map((p) => Math.round(p * 1000) / 1000) } } : {}) } as Asset;
        dispatch({ type: 'ADD_ASSET', asset });
        void persistLocalMedia(asset.id, url); // the narration is a blob: URL; keep it so the clip still plays after a reload
        // TLN-032 Regenerate narration: the new audio replaces the old one on the same clip, same place, same track
        const old = replaceId ? timelineRef.current.clips.find((c) => c.id === replaceId) : undefined;
        if (old) {
          const lenSec = asset.duration ?? old.duration;
          setTimeline({ ...timelineRef.current, clips: timelineRef.current.clips.map((c) => (c.id === old.id ? { ...c, assetId: asset.id, name, duration: lenSec, trimStart: 0, trimEnd: 0, speed: 1, tts } : c)) });
          window.dispatchEvent(new CustomEvent(QA_AFTER_ADD_EVENT));
          tlStatus('regenerate', 'The narration was regenerated in place.', { clipId: old.id, done: true });
          return;
        }
        // the scene was made longer to fit the line: later clips, layers and cues move later with it (the plan's own ripple), then the line is placed
        let tl = timelineRef.current;
        const rippleClip = tl.clips.find((c) => c.id === (target as RippleTarget | undefined)?.rippleClipId);
        const rippleAsset = rippleClip && assetsRef.current.find((a) => a.id === rippleClip.assetId);
        const imageryPick = (fit as { hold?: string; imagery?: { id: string; name?: string } | null } | undefined)?.hold === 'imagery' ? (fit as { imagery?: { id: string; name?: string } | null }).imagery ?? null : null;
        const holdKind: HoldKind | 'imagery' | null = imageryPick && Number(fit?.extendSec) > 0 ? 'imagery' : rippleAsset?.type === 'video' && Number(fit?.extendSec) > 0 ? ((fit as { hold?: HoldKind } | undefined)?.hold ?? 'freeze') : null;
        const rippled = rippleTimeline(tl, target as RippleTarget | undefined, fit?.extendSec, !!holdKind);
        if (rippled) {
          tl = rippled.timeline;
          const holdPlan = holdKind && rippleClip ? planHold(rippleClip, rippled.extendSec, holdKind === 'imagery' ? 'freeze' : holdKind) : null;
          if (holdPlan && rippleClip && holdKind === 'imagery' && imageryPick) {
            // an approved picture the person chose covers the extra seconds after the scene (FIT-009)
            const held = { ...freezeClip(rippleClip, holdPlan, imageryPick.id, generateId), name: `${imageryPick.name ?? 'Picture'} (approved picture)` };
            tl = { ...tl, clips: [...tl.clips, held], transitions: retargetTransitionsToHeldEnd(tl.transitions ?? [], rippleClip.id, held.id) };
          } else if (holdPlan && rippleClip) {
            if (holdKind === 'loop') {
              const linked = (rippleClip.linkedClipIds ?? []).map((id) => tl.clips.find((c) => c.id === id)).filter((c): c is Clip => !!c);
              const copies = loopClips(rippleClip, holdPlan, generateId, linked);
              const lastId = lastLoopPictureId(copies, holdPlan, linked.length);
              tl = { ...tl, clips: [...tl.clips, ...copies], ...(lastId ? { transitions: retargetTransitionsToHeldEnd(tl.transitions ?? [], rippleClip.id, lastId) } : {}) };
            } else {
              const frame = await captureFrame(rippleAsset!.url, holdPlan.freezeSourceSec ?? 0);
              const frameAsset: Asset = { id: generateId(), name: `${rippleClip.name} (last frame)`, type: 'image', url: URL.createObjectURL(frame.blob), width: frame.width, height: frame.height, createdAt: new Date().toISOString() } as Asset;
              dispatch({ type: 'ADD_ASSET', asset: frameAsset });
              void persistLocalMedia(frameAsset.id, frameAsset.url);
              const held = freezeClip(rippleClip, holdPlan, frameAsset.id, generateId);
              tl = { ...tl, clips: [...tl.clips, held], transitions: retargetTransitionsToHeldEnd(tl.transitions ?? [], rippleClip.id, held.id) };
            }
          }
          for (const u of rippled.overlayUpdates) dispatch({ type: 'UPDATE_OVERLAY', overlayId: u.id, updates: { start: u.startSec, ...(u.endSec !== undefined ? { end: u.endSec } : {}) } } as never);
        }
        // FIT-010: the closing fade was shortened so the line ends before it starts (the fade stays, only shorter)
        const newFadeSec = Number((fit as { transitionNewSec?: number } | undefined)?.transitionNewSec);
        const fadeIds = new Set(((target as { transitionIds?: string[] } | undefined)?.transitionIds) ?? []);
        const fadeClipId = (target as { fadeClipId?: string } | undefined)?.fadeClipId;
        if (Number.isFinite(newFadeSec) && newFadeSec > 0 && fadeClipId) tl = { ...tl, clips: tl.clips.map((c) => (c.id === fadeClipId ? { ...c, fadeOut: Math.min(c.fadeOut ?? newFadeSec, newFadeSec) } : c)) };
        if (Number.isFinite(newFadeSec) && newFadeSec > 0 && fadeIds.size) tl = { ...tl, transitions: (tl.transitions ?? []).map((t) => (fadeIds.has(t.id) ? { ...t, duration: Math.min(t.duration, newFadeSec) } : t)) };
        // TLN-010: narration lives on its own "Smart Speech" track (one that is free at the playhead, else a new one), never on top of the footage's own audio
        const dur = asset.duration ?? 3;
        const free = (t: { id: string; kind: string; locked?: boolean }) => t.kind === 'audio' && !t.locked && !tl.clips.some((c) => c.trackId === t.id && c.startTime < at + dur && clipEndTime(c) > at);
        let track = tl.tracks.find((t) => free(t) && t.name === 'Smart Speech') ?? tl.tracks.find(free);
        if (!track) { tl = addTrack(tl, 'audio'); track = tl.tracks[tl.tracks.length - 1]; }
        if (track.name !== 'Smart Speech' && !tl.clips.some((c) => c.trackId === track!.id)) { const tid = track.id; tl = { ...tl, tracks: tl.tracks.map((t) => (t.id === tid ? { ...t, name: 'Smart Speech' } : t)) }; track = tl.tracks.find((t) => t.id === tid)!; }
        const next = addClipToTrack(tl, track.id, asset, at);
        const added = next.clips.find((c) => c.assetId === asset.id);
        setTimeline({ ...next, clips: next.clips.map((c) => (c === added ? { ...c, tts, ...(Number.isFinite(volume) && (volume as number) < 1 ? { volume: Math.max(0, volume as number) } : {}) } : c)) });
        // the fit line the window showed before Add is an estimate; this one is what was really placed: the length of the audio file itself
        const placedTarget = target as { endSec?: number } | undefined;
        const afterFit = placedTarget && Number.isFinite(placedTarget.endSec) ? fitAfterInsert({ startSec: at, audioSec: dur, sceneEndSec: (placedTarget.endSec as number) + (rippled?.extendSec ?? 0), reserveSec: Number.isFinite(newFadeSec) && (fadeIds.size || fadeClipId) ? newFadeSec : 0 }) : null;
        tlStatus('added', `Added ${dur.toFixed(2)} s of narration (measured from the audio)${rippled && rippled.extendSec > 0 ? `; the scene is ${rippled.extendSec.toFixed(2)} s longer, later clips moved by the same amount` : ''}.${afterFit ? ` ${afterFit.message}` : ''}`, { done: true, durationSec: dur, extendSec: rippled?.extendSec ?? 0, ...(afterFit ? { fitAfter: afterFit } : {}) });
        // the quality check runs on what was just added; it opens only when something needs attention (see timeline-qa-dialog.tsx)
        window.dispatchEvent(new CustomEvent(QA_AFTER_ADD_EVENT));
      },
    }, typeof text === 'string' ? text : '', preset && typeof preset === 'object' && !('nativeEvent' in (preset as object)) ? preset : {});
  }, [dispatch, setTimeline, timelineRef, currentTime, rippleTimeline]);

  // A Smart Text's "Convert to Smart Speech" button asks for the window with its text
  useEffect(() => {
    const on = (e: Event) => handleOpenSpeech((e as CustomEvent<{ text?: string }>).detail?.text);
    window.addEventListener(OPEN_SPEECH_EVENT, on);
    return () => window.removeEventListener(OPEN_SPEECH_EVENT, on);
  }, [handleOpenSpeech]);

  // ── The workflow bar's actions (timeline-workflow-bar.tsx): each runs on the live timeline and reports back with a status event ──
  const SCENE_RX = /^Scene \d+$/;
  useEffect(() => {
    const onAddVideo = (e: Event) => {
      const files = ((e as CustomEvent).detail?.files ?? []) as File[];
      if (!files.length) return;
      tlStatus('video', 'Adding the video…', { busy: true });
      void placeFiles(files, undefined, 0).then(() => tlStatus('video', 'Video added to the timeline.', { done: true }));
    };
    const onDetect = async () => {
      const tl = timelineRef.current;
      const videos = tl.clips.filter((c) => tl.tracks.find((t) => t.id === c.trackId)?.kind === 'video');
      const chosen = videos.find((c) => selectedRef.current.includes(c.id)) ?? videos[0];
      const asset = chosen && assetsRef.current.find((a) => a.id === chosen.assetId);
      if (!chosen || !asset?.url || asset.type === 'image') { tlStatus('detect', 'Add a video to the timeline first.', { error: true }); return; }
      tlStatus('detect', 'Looking at the video…', { busy: true });
      try {
        const file = await (await fetch(asset.url)).blob();
        const dur = Math.max(1, ...tl.clips.map((c) => clipEndTime(c)));
        const done = await analyzeTimelineClip({ file, clip: { id: chosen.id, name: chosen.name, startTime: chosen.startTime, duration: chosen.duration, trimStart: chosen.trimStart ?? 0, speed: chosen.speed }, otherClips: [], titles: [], durationSec: dur, ocr: false, store: analysisStore(),
          onProgress: (p: { message?: string }) => tlStatus('detect', p.message || 'Looking at the video…', { busy: true }) });
        const scenes = (done.index?.scenes ?? []) as Array<{ startSec: number; endSec: number }>;
        const now = timelineRef.current;
        const keep = (now.markers ?? []).filter((m) => !SCENE_RX.test(m.label ?? ''));
        const marks = scenes.map((sc, i) => ({ id: generateId(), time: Math.round(sc.startSec * 1000) / 1000, color: '#f5a524', label: `Scene ${i + 1}` }));
        setTimeline({ ...now, markers: [...keep, ...marks] });
        tlStatus('detect', `${scenes.length} scene${scenes.length === 1 ? '' : 's'} found${scenes.length ? ': ' + scenes.map((sc) => sc.startSec.toFixed(1) + ' s').join(', ') : ''}.`, { done: true, scenes: scenes.map((sc) => [sc.startSec, sc.endSec]) });
      } catch (err) { tlStatus('detect', `The video could not be analyzed: ${err instanceof Error ? err.message : String(err)}`, { error: true }); }
    };
    const onAutoSync = () => {
      const tl = timelineRef.current;
      const starts = (tl.markers ?? []).filter((m) => SCENE_RX.test(m.label ?? '')).map((m) => m.time).sort((a, b) => a - b);
      const plan = planAutoSync(tl, starts);
      if (plan.moves.length) setTimeline(applyAutoSync(tl, plan));
      tlStatus('sync', plan.note, { done: plan.moves.length > 0 || plan.inSync > 0, moves: plan.moves, inSync: plan.inSync });
    };
    const onRegenerate = (e: Event) => {
      const id = String((e as CustomEvent).detail?.clipId ?? '');
      const clip = timelineRef.current.clips.find((c) => c.id === id && c.tts);
      if (!clip) { tlStatus('regenerate', 'Select a narration clip first.', { error: true }); return; }
      const t = clip.tts as { text?: string; provider?: string; voice?: string; language?: string };
      handleOpenSpeech(t.text ?? '', { provider: t.provider, voice: t.voice, language: t.language, replaceClipId: clip.id });
    };
    const onCaptions = (e: Event) => {
      const id = String((e as CustomEvent).detail?.clipId ?? '');
      const tl = timelineRef.current;
      const targets = tl.clips.filter((c) => c.tts && (!id || c.id === id));
      const made = new Map(targets.map((c) => [c.id, captionsFromSpeech(c)] as const).filter(([, v]) => v));
      if (!made.size) { tlStatus('captions', 'Select a narration clip with timing first.', { error: true }); return; }
      setTimeline({ ...tl, clips: tl.clips.map((c) => (made.has(c.id) ? { ...c, captions: made.get(c.id) as Clip['captions'] } : c)) });
      const n = [...made.values()].reduce((a, v) => a + ((v as { words?: unknown[] }).words?.length ?? 0), 0);
      tlStatus('captions', `Captions made from the narration: ${n} words, timed like the voice.`, { done: true, words: n });
    };
    const onOpenSpeech = (e: Event) => { const dt = (e as CustomEvent).detail ?? {}; handleOpenSpeech(dt.text ?? '', dt.preset ?? {}); };
    window.addEventListener(TL_EVENTS.addVideo, onAddVideo);
    window.addEventListener(TL_EVENTS.detectScenes, onDetect);
    window.addEventListener(TL_EVENTS.autoSync, onAutoSync);
    window.addEventListener(TL_EVENTS.regenerate, onRegenerate);
    window.addEventListener(TL_EVENTS.openSpeech, onOpenSpeech);
    window.addEventListener(TL_EVENTS.captions, onCaptions);
    return () => {
      window.removeEventListener(TL_EVENTS.addVideo, onAddVideo);
      window.removeEventListener(TL_EVENTS.detectScenes, onDetect);
      window.removeEventListener(TL_EVENTS.autoSync, onAutoSync);
      window.removeEventListener(TL_EVENTS.regenerate, onRegenerate);
      window.removeEventListener(TL_EVENTS.openSpeech, onOpenSpeech);
      window.removeEventListener(TL_EVENTS.captions, onCaptions);
    };
  }, [placeFiles, setTimeline, timelineRef, assetsRef, handleOpenSpeech]);

  // Template Generator (classic editor's wizard): its composition is placed on this timeline in one undo step
  const handleOpenGenerator = useCallback(async () => {
    const [{ TemplateGeneratorModal }, { generatorHostOptions }] = await Promise.all([
      import('../../../components/modals/TemplateGeneratorModal.jsx'),
      import('@cinegen/lib/occ/template-generator-host'),
    ]);
    const modal = new TemplateGeneratorModal({
      ...generatorHostOptions(assets), // [remix] this editor's libraries, GL transitions, project media ("My media") and video export
      onConfirm: (result: { composition?: Composition }) => {
        if (!result?.composition) return;
        // [remix] starts at the playhead and is ONE undo step (a BATCH), so a single Undo removes everything the generator added
        const applied = applyComposition(timelineRef.current, result.composition, currentTime);
        dispatch({ type: 'BATCH', actions: [
          ...applied.assets.map((asset) => ({ type: 'ADD_ASSET' as const, asset })),
          ...applied.overlays.map((overlay) => ({ type: 'ADD_OVERLAY' as const, overlay })),
          { type: 'SET_TIMELINE' as const, timelineId: timelineRef.current.id, timeline: applied.timeline },
        ] });
      },
    });
    modal.open();
  }, [dispatch, setTimeline, timelineRef, assets, currentTime]);

  // Personalization hub (contacts, tokens, per-contact generation) — the classic editor's own window
  const handleOpenPersonalization = useCallback(async () => {
    const { VideoPersonalizationHub } = await import('../../../components/modals/VideoPersonalizationHub.jsx');
    new VideoPersonalizationHub({ onComplete: () => {}, onError: (e: unknown) => console.warn('Personalization error', e) }).open();
  }, []);

  return { handleDesktopFilesDrop, handleRateStretch, handleOpenSpeech, handleOpenGenerator, handleOpenPersonalization };
}

/** Capture-phase drag handlers of the editor root: Library cards and desktop files dropped on the timeline. */
export function libraryDropHandlers(opts: {
  editorRef: RefObject<HTMLDivElement | null>;
  timelineRef: MutableRefObject<Timeline>;
  pxPerSecondRef: MutableRefObject<number>;
  currentTime: number;
  onLibraryDrop?: (drag: LibraryDrag, ctx: LibraryDropCtx) => void;
  handleDesktopFilesDrop: (e: React.DragEvent) => void;
}) {
  const { editorRef, timelineRef, pxPerSecondRef, currentTime, onLibraryDrop, handleDesktopFilesDrop } = opts;
  const clearTargets = () => editorRef.current?.querySelectorAll('.lib-drop-target').forEach((n) => n.classList.remove('lib-drop-target'));
  return {
    onDragOverCapture: (e: React.DragEvent) => {
      if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; return; } // desktop files
      if (!hasLibraryDrag(e.dataTransfer.types)) return;
      if ((e.target as Element).closest?.('.overlay-track')) return; // the Overlays row handles its own drops
      e.preventDefault(); e.dataTransfer.dropEffect = 'copy';
      const el = (e.target as Element).closest?.('.clip-card, .track-row[data-track-id]') as HTMLElement | null;
      editorRef.current?.querySelectorAll('.lib-drop-target').forEach((n) => { if (n !== el) n.classList.remove('lib-drop-target'); });
      el?.classList.add('lib-drop-target');
    },
    onDragLeaveCapture: (e: React.DragEvent) => { if (!editorRef.current?.contains(e.relatedTarget as Node | null)) clearTargets(); },
    onDropCapture: (e: React.DragEvent) => {
      if (e.dataTransfer.files.length > 0 && !hasLibraryDrag(e.dataTransfer.types)) { handleDesktopFilesDrop(e); return; }
      if (!hasLibraryDrag(e.dataTransfer.types)) return;
      const target = e.target as Element;
      clearTargets();
      if (target.closest?.('.overlay-track')) return;
      const drag = decodeLibraryDrag(e.dataTransfer.getData(LIBRARY_DND));
      if (!drag || !onLibraryDrop) return;
      e.preventDefault(); e.stopPropagation(); // not an asset / clip drop: keep CineGen's own drop handler out of it
      const trackEl = target.closest('.track-row[data-track-id]') as HTMLElement | null;
      const trackId = trackEl?.getAttribute('data-track-id') ?? undefined;
      const clipEl = target.closest('.clip-card') as HTMLElement | null;
      const clipId = clipEl?.getAttribute('data-clip-id') ?? undefined;
      const clipsEl = trackEl?.querySelector('.track-row__clips') as HTMLElement | null;
      const time = clipsEl ? Math.max(0, (e.clientX - clipsEl.getBoundingClientRect().left) / pxPerSecondRef.current) : currentTime;
      const trackKind = trackId ? timelineRef.current.tracks.find((t) => t.id === trackId)?.kind : undefined;
      onLibraryDrop(drag, { time, clipId, trackId, trackKind });
    },
  };
}
