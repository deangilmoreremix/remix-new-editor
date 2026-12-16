// [remix] Host-only timeline behaviour (desktop-file drop, Library drag and drop, Alt-drag rate stretch, Smart Speech, Template Generator,
// Personalization hub) kept out of timeline-editor.tsx so that file stays close to the vendored CineGen copy (see timeline-parity.test.ts).
import { useCallback, useEffect, useRef, type MutableRefObject, type RefObject } from 'react';
import type { Timeline } from '@cinegen/types/timeline';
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
import { QA_AFTER_ADD_EVENT } from './timeline-qa-dialog';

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

  // Files dragged in from the desktop: import through the media pool, then place at the drop position.
  const handleDesktopFilesDrop = useCallback((e: React.DragEvent) => {
    const files = Array.from(e.dataTransfer.files).filter((f) => /^(video|audio|image)\//.test(f.type));
    e.preventDefault(); e.stopPropagation();
    if (files.length === 0) return;
    const target = e.target as Element;
    const trackEl = target.closest?.('.track-row[data-track-id]') as HTMLElement | null;
    const clipsEl = trackEl?.querySelector('.track-row__clips') as HTMLElement | null;
    let time = clipsEl ? Math.max(0, (e.clientX - clipsEl.getBoundingClientRect().left) / pxPerSecondRef.current) : currentTimeRef.current;
    let trackId = trackEl?.getAttribute('data-track-id') ?? undefined;
    void (async () => {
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
    })();
  }, [handleDropAsset, pxPerSecondRef, currentTimeRef, assetsRef, timelineRef]);

  const handleRateStretch = useCallback((clipId: string, speed: number, startTime: number) => {
    const next = rateStretchTimeline(timelineRef.current, clipId, speed, startTime);
    if (next) setTimeline(next);
  }, [setTimeline, timelineRef]);

  type RippleTarget = { rippleClipId?: string };
  /**
   * Makes the picture clip longer by `extendSec` and pushes everything after it later: clips on every track, on-screen layers (overlays) and their cues.
   * Transitions follow their clips (they name them), and caption words follow the audio clips they are made from. Returns the new timeline and the layer changes; nothing is applied here.
   */
  const rippleTimeline = useCallback((tl: Timeline, target: RippleTarget | undefined, extendSec: number | undefined) => {
    if (!target?.rippleClipId || !(Number(extendSec) > 0)) return null;
    const clip = tl.clips.find((c) => c.id === target.rippleClipId);
    if (!clip) return null;
    const items = [
      ...tl.clips.filter((c) => c.id !== clip.id).map((c) => ({ id: c.id, kind: 'clip' as const, startSec: c.startTime, endSec: clipEndTime(c) })),
      ...overlaysRef.current.map((o) => ({ id: o.id, kind: 'overlay' as const, startSec: o.start, endSec: o.end })),
    ];
    const plan = planRipple({ fps: 30, scenes: [{ id: clip.id, startSec: clip.startTime, endSec: clipEndTime(clip) }], sceneId: clip.id, extendSec, items }) as { updates: Array<{ id: string; kind: string; startSec: number; endSec?: number }>; extendSec: number };
    if (!(plan.extendSec > 0)) return null;
    const byId = new Map(plan.updates.map((u) => [u.id, u]));
    const timeline: Timeline = { ...tl, clips: tl.clips.map((c) => {
      if (c.id === clip.id) return { ...c, duration: c.duration + plan.extendSec * (c.speed || 1) };
      const u = byId.get(c.id);
      return u && u.kind === 'clip' ? { ...c, startTime: u.startSec } : c;
    }) };
    return { timeline, overlayUpdates: plan.updates.filter((u) => u.kind === 'overlay') };
  }, []);

  // Smart Speech (classic editor's modal): generated audio -> asset + audio clip at the playhead, settings kept on the clip
  const handleOpenSpeech = useCallback((text?: unknown) => { // also used as a click handler, so the argument may be an event
    openSmartSpeech({
      clips: () => timelineRef.current.clips,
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
        setTimeline({ ...tl, clips: tl.clips.map((c) => (tl.tracks.find((t) => t.id === c.trackId)?.kind === 'video' ? { ...c, volume } : c)) });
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
        const stillScene = sel.length === 1 && assetsRef.current.find((a) => a.id === sel[0].assetId)?.type === 'image';
        return { ...resolveSpeechTarget({ videoSec, playheadSec: currentTimeRef.current, selection, voiceovers, canRipple: stillScene }), canTrim: false, rippleClipId: stillScene ? sel[0].id : undefined };
      },
      add: async ({ url, duration, tts, name, startSec, target, fit }) => {
        // where the line goes: an explicit start (modes), else where the window fitted it, else the playhead
        const at = Number.isFinite(startSec) ? Math.max(0, startSec as number) : Number.isFinite(target?.startSec) ? (target as { startSec: number }).startSec : currentTime;
        const asset: Asset = { id: generateId(), name, type: 'audio', url, duration, createdAt: new Date().toISOString() };
        dispatch({ type: 'ADD_ASSET', asset });
        void persistLocalMedia(asset.id, url); // the narration is a blob: URL; keep it so the clip still plays after a reload
        // the scene was made longer to fit the line: later clips, layers and cues move later with it (the plan's own ripple), then the line is placed
        let tl = timelineRef.current;
        const rippled = rippleTimeline(tl, target as RippleTarget | undefined, fit?.extendSec);
        if (rippled) {
          tl = rippled.timeline;
          for (const u of rippled.overlayUpdates) dispatch({ type: 'UPDATE_OVERLAY', overlayId: u.id, updates: { start: u.startSec, ...(u.endSec !== undefined ? { end: u.endSec } : {}) } } as never);
        }
        // a free audio track at the playhead (the narration must not sit on top of the footage's own audio); add one when none is free
        const dur = asset.duration ?? 3;
        const free = (t: { id: string; kind: string; locked?: boolean }) => t.kind === 'audio' && !t.locked && !tl.clips.some((c) => c.trackId === t.id && c.startTime < at + dur && clipEndTime(c) > at);
        let track = tl.tracks.find(free);
        if (!track) { tl = addTrack(tl, 'audio'); track = tl.tracks[tl.tracks.length - 1]; }
        const next = addClipToTrack(tl, track.id, asset, at);
        const added = next.clips.find((c) => c.assetId === asset.id);
        setTimeline({ ...next, clips: next.clips.map((c) => (c === added ? { ...c, tts } : c)) });
        // the quality check runs on what was just added; it opens only when something needs attention (see timeline-qa-dialog.tsx)
        window.dispatchEvent(new CustomEvent(QA_AFTER_ADD_EVENT));
      },
    }, typeof text === 'string' ? text : '');
  }, [dispatch, setTimeline, timelineRef, currentTime, rippleTimeline]);

  // A Smart Text's "Convert to Smart Speech" button asks for the window with its text
  useEffect(() => {
    const on = (e: Event) => handleOpenSpeech((e as CustomEvent<{ text?: string }>).detail?.text);
    window.addEventListener(OPEN_SPEECH_EVENT, on);
    return () => window.removeEventListener(OPEN_SPEECH_EVENT, on);
  }, [handleOpenSpeech]);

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
