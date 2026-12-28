

import { resolveFit, DEFAULT_ASPECT } from '@cinegen/lib/occ/frame-geometry';
import { exportClipsOf, exportTotalDuration, exportOverlaysOf, exportTransitionsOf } from '@cinegen/lib/occ/export-args';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useWorkspace, getActiveTimeline } from '@cinegen/components/workspace/workspace-shell';
import { ExportSettings, type ExportExtras } from './export-settings';
import { RenderProgress } from './render-progress';
import { cinegenFcpxml } from '@cinegen/lib/occ/fcpxml';
import type { ExportPreset, ExportJob } from '@cinegen/types/export';
import { clipEffectiveDuration, clipEndTime } from '@cinegen/types/timeline';
import { flattenCompounds } from '@cinegen/lib/editor/stage1'; // [remix] Stage 1: compound clips export as their content
import { exportClipsFromTimeline, exportTracksFromTimeline, exportTransitionsFromTimeline } from '@cinegen/lib/editor/export-mapping';
import { applyExportRange, applyRangeToOverlays, resolveTimelineRange } from '@cinegen/lib/editor/range/timeline-range'; // [remix] Fix B2: export range
import { exportBlockers, describeBlockers } from '@cinegen/lib/export-blockers';
import { PersonalizedOutput } from './personalized-output';
import { ExportFileQa } from './export-file-qa'; // [remix] quality check of the finished file
import { exportNotifier } from '@cinegen/lib/export/export-notify'; // [remix] notifications
import { fastAudioEligibility } from '@cinegen/lib/export/fastAudioPath'; // [remix] REN-018
import { timelineCues, timelineTimingMetadata } from '@cinegen/lib/export/timelineSidecars'; // [remix] REN-032 / REN-033
import { cuesToJson, cuesToSrt, cuesToVtt, downloadText } from '../../../lib/export/sidecars';

/** [remix] REN-037: the render in progress is written here; a reload or crash leaves it behind and the Export tab offers to run it again */
const PENDING_KEY = 'remix.render.pending.v1';
const INTERRUPTED = 'The render was interrupted when the page was closed or reloaded.';
interface PendingRender { projectId: string | null; timelineId: string; preset: ExportPreset; fps: number; extras?: ExportExtras; startedAt: string; jobId?: string }
const readPending = (): PendingRender | null => { try { const v = JSON.parse(localStorage.getItem(PENDING_KEY) || 'null'); return v && v.preset ? v : null; } catch { return null; } };
const writePending = (v: PendingRender | null) => { try { if (v) localStorage.setItem(PENDING_KEY, JSON.stringify(v)); else localStorage.removeItem(PENDING_KEY); } catch { /* storage unavailable */ } };

export function ExportTab() {
  const { state, dispatch, projectId } = useWorkspace();
  const pollRef = useRef<NodeJS.Timeout | null>(null);
  const announced = useRef<Set<string>>(new Set());
  // [remix] set by ExportSettings: renders with the options chosen there (optionally one video per contact)
  const renderRef = useRef<((contactIds?: string[]) => void) | null>(null);

  const activeTimeline = getActiveTimeline(state);
  const exportRange = useMemo(() => resolveTimelineRange(activeTimeline.range, activeTimeline.duration), [activeTimeline.range, activeTimeline.duration]); // [remix] Fix B2
  const exportTimeline = useMemo(() => applyExportRange(flattenCompounds(activeTimeline, { bake: !!exportRange }), exportRange), [activeTimeline, exportRange]);
  const exportClips = useMemo(() => exportClipsFromTimeline(exportTimeline, state.assets), [exportTimeline, state.assets]);
  const hasClips = exportClips.length > 0;
  // Clips that were dropped from the render, and why (so a disabled Render button can explain itself).
  const blockedReason = useMemo(() => describeBlockers(exportBlockers(activeTimeline.clips, state.assets)), [activeTimeline.clips, state.assets]);
  const totalDuration = Math.max(
    exportTimeline.duration,
    ...exportTimeline.clips.map(clipEndTime),
  );
  const activeJob = state.exports.find(
    (e) => e.status === 'queued' || e.status === 'rendering'
  );
  const latestJob = state.exports[state.exports.length - 1];

  // [remix] REN-036: the last render's options, so Retry runs the same render again (a new renderer call, not a replay of the old result)
  const lastRender = useRef<{ preset: ExportPreset; fps: number; extras?: ExportExtras } | null>(null);
  const [interrupted, setInterrupted] = useState<PendingRender | null>(null);
  // a render that was running when this page was closed or crashed (same project) is offered again
  useEffect(() => { const p = readPending(); if (p && (p.projectId ?? null) === (projectId ?? null)) setInterrupted(p); }, [projectId]);
  const fastPath = useMemo(() => fastAudioEligibility(exportClips as never, { overlays: (state.overlays ?? []).length, transitions: exportTimeline.transitions?.length ?? 0 }), [exportClips, state.overlays, exportTimeline.transitions]);
  const cues = useMemo(() => timelineCues(exportTimeline), [exportTimeline]);

  const handleRender = useCallback(async (preset: ExportPreset, fps: number, extras?: ExportExtras) => {
    lastRender.current = { preset, fps, extras };
    setInterrupted(null);
    writePending({ projectId: projectId ?? null, timelineId: activeTimeline.id, preset, fps, extras, startedAt: new Date().toISOString() });
    try {
      const job = await window.electronAPI.export.start({
        preset,
        fps,
        clips: exportClips,
        tracks: exportTracksFromTimeline(exportTimeline),
        masterVolume: exportTimeline.masterVolume ?? 1, // [remix] Stage 4
        totalDuration,
        // [remix] OpenChatCut export bitrate + render check
        videoBitrate: extras?.videoBitrate, qa: extras?.qa, aspect: extras?.aspect, size: extras?.size, fastAudio: extras?.fastAudio, container: extras?.container, // [remix] Stage 11
        // [remix] Personalized output: one video per contact, named after the timeline
        title: activeTimeline.name, projectId: projectId ?? undefined, ...(extras?.contactIds?.length ? { contactIds: extras.contactIds } : {}),
        // [remix] OpenChatCut motion-graphics templates on the overlay lane are rendered into the export
        // [remix] visual overlays (text, stickers, call buttons, End Screens, Connect Forms…) are drawn into the render; interactive forms stay player-only
        overlays: applyRangeToOverlays(state.overlays ?? [], exportRange).filter((o) => o.type !== 'mg-template' && o.type !== 'hyperframes'),
        mgOverlays: applyRangeToOverlays(state.overlays ?? [], exportRange).filter((o) => o.type === 'mg-template').map((o) => ({ id: o.id, name: o.name, start: o.start, end: o.end, code: o.code, props: o.props })),
        // [hyperframes] verified HyperFrames animations on the overlay lane (rendered by the sandboxed export runner)
        hfOverlays: applyRangeToOverlays(state.overlays ?? [], exportRange).filter((o) => o.type === 'hyperframes').map((o) => ({ id: o.id, name: o.name, start: o.start, end: o.end, blockId: o.blockId, props: o.props, blockWidth: o.blockWidth, blockHeight: o.blockHeight })),
        // [remix] OpenChatCut GL transitions on dissolve cuts
        transitions: exportTransitionsFromTimeline(exportTimeline),
      });
      writePending({ projectId: projectId ?? null, timelineId: activeTimeline.id, preset, fps, extras, startedAt: new Date().toISOString(), jobId: job.id });
      dispatch({ type: 'ADD_EXPORT', exportJob: job });
    } catch (error) {
      writePending(null);
      console.error('Failed to start render:', error);
      // the export never started, so there is no job: say so (the Export tab shows nothing at all in this case)
      exportNotifier(`start-${Date.now().toString(36)}`, { projectId }).fail(error, { showHere: true });
    }
  }, [dispatch, exportClips, totalDuration, exportTimeline, state.overlays, exportRange, activeTimeline.name, projectId]);

  // a finished, failed or cancelled render is not "interrupted": it was handled in this page
  useEffect(() => { if (latestJob && latestJob.status !== 'queued' && latestJob.status !== 'rendering' && latestJob.error !== INTERRUPTED) { const p = readPending(); if (p?.jobId === latestJob.id) writePending(null); } }, [latestJob?.status, latestJob?.id]);
  const recover = useCallback(() => { const p = interrupted; if (!p) return; void handleRender(p.preset, p.fps, p.extras); }, [interrupted, handleRender]);
  const dismissRecovery = useCallback(() => { writePending(null); setInterrupted(null); }, []);

  const cancelRender = useCallback(async () => { if (activeJob) await window.electronAPI.export.cancel(activeJob.id); }, [activeJob]);
  const retryRender = useCallback(() => { const l = lastRender.current; if (l) void handleRender(l.preset, l.fps, l.extras); }, [handleRender]);
  const fileBase = (activeTimeline.name || 'timeline').replace(/[^a-z0-9 _-]+/gi, '').trim() || 'timeline';
  const fpsForFiles = lastRender.current?.fps ?? 30;

  useEffect(() => {
    if (!activeJob) {
      if (pollRef.current) clearInterval(pollRef.current);
      return;
    }

    pollRef.current = setInterval(async () => {
      try {
        const updated = await window.electronAPI.export.poll(activeJob.id);
        dispatch({
          type: 'UPDATE_EXPORT',
          exportId: activeJob.id,
          updates: {
            status: updated.status,
            progress: updated.progress,
            outputUrl: updated.outputUrl,
            fileSize: updated.fileSize,
            error: updated.error,
            completedAt: updated.completedAt,
            qa: updated.qa,
            qaStatus: updated.qaStatus,
            done: updated.done,
            total: updated.total,
            label: updated.label,
            failures: updated.failures,
            pathUsed: updated.pathUsed,
            resolution: updated.resolution,
            warnings: updated.warnings,
            plan: updated.plan,
          },
        });
        // a finished export is a video the user made: list it in Caption Studio's "Your videos" (a blob: file, so for this visit only)
        if (updated.status === 'complete' && updated.outputUrl && !announced.current.has(activeJob.id)) {
          announced.current.add(activeJob.id);
          void import('../../../lib/captionStudio/videos.js').then((m) => m.announceVideo({ url: updated.outputUrl, title: 'Timeline export', studio: 'cinegen' })).catch(() => {});
        }
      } catch (err) {
        // [remix] REN-037: a render saved with the project as "rendering" whose job no longer exists (the page was closed or reloaded) is over
        if (/Unknown export/i.test(err instanceof Error ? err.message : String(err))) {
          dispatch({ type: 'UPDATE_EXPORT', exportId: activeJob.id, updates: { status: 'failed', error: INTERRUPTED } });
        }
        /* other polling failures are non-fatal */
      }
    }, 2000);

    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
    };
  }, [activeJob?.id, dispatch]);

  return (
    <div className="export-tab">
      <div className="export-tab__panel">
        <h2 className="export-tab__title">Export</h2>
        <p className="export-tab__subtitle">
          Render your timeline as an MP4 video
        </p>

        <div className="export-tab__cols" data-testid="export-columns">
          <div className="export-tab__col" data-testid="export-col-settings">
            <h3 className="export-tab__col-title">Render options</h3>
            <ExportSettings renderRef={renderRef} hasClips={hasClips} blockedReason={blockedReason} fastPath={fastPath} onRender={handleRender} aspect={activeTimeline.aspect ?? DEFAULT_ASPECT} fit={resolveFit(undefined, activeTimeline)} onFit={(fit) => dispatch({ type: 'SET_TIMELINE', timelineId: activeTimeline.id, timeline: { ...activeTimeline, fit } })} onAspect={(aspect) => dispatch({ type: 'SET_TIMELINE', timelineId: activeTimeline.id, timeline: { ...activeTimeline, aspect } })} />
          </div>
          <div className="export-tab__col" data-testid="export-col-output">
            <h3 className="export-tab__col-title">Output</h3>
            <PersonalizedOutput renderRef={renderRef} busy={!!activeJob} hasClips={hasClips} />
        {/* [remix] OpenChatCut FCPXML export (Final Cut Pro / Premiere / DaVinci Resolve) */}
        <div style={{ display: 'flex', gap: 8, marginTop: 12, alignItems: 'center' }}>
          <button type="button" disabled={!hasClips} data-help="export fcpxml" data-testid="export-fcpxml" onClick={() => {
            const xml = cinegenFcpxml(exportTimeline, state.assets, { title: activeTimeline.name });
            const url = URL.createObjectURL(new Blob([xml], { type: 'application/xml' }));
            const a = document.createElement('a'); a.href = url; a.download = `${activeTimeline.name || 'timeline'}.fcpxml`; a.click();
            setTimeout(() => URL.revokeObjectURL(url), 5000);
          }}>Export FCPXML</button>
          <span style={{ fontSize: 11, opacity: 0.65 }}>For Final Cut Pro, Premiere and DaVinci Resolve. Relink the media after import.</span>
        </div>

        {/* [remix] REN-032 / REN-033: caption files and the timing metadata, from the same clips the render reads */}
        <div style={{ display: 'flex', gap: 8, marginTop: 12, alignItems: 'center', flexWrap: 'wrap' }} data-testid="export-sidecars">
          <button type="button" disabled={!cues.length} data-help="export captions srt" data-testid="export-captions-srt" onClick={() => downloadText(`${fileBase}.srt`, cuesToSrt(cues), 'application/x-subrip')}>Captions (.srt)</button>
          <button type="button" disabled={!cues.length} data-help="export captions vtt" data-testid="export-captions-vtt" onClick={() => downloadText(`${fileBase}.vtt`, cuesToVtt(cues), 'text/vtt')}>Captions (.vtt)</button>
          <button type="button" disabled={!cues.length} data-help="export captions json" data-testid="export-captions-json" onClick={() => downloadText(`${fileBase}.captions.json`, cuesToJson(cues, { source: 'timeline-editor', durationSec: totalDuration }), 'application/json')}>Captions (.json)</button>
          <button type="button" disabled={!hasClips} data-help="export timing metadata" data-testid="export-timing-json" onClick={() => downloadText(`${fileBase}.timing.json`, timelineTimingMetadata(exportTimeline, fpsForFiles), 'application/json')}>Timing metadata (.json)</button>
          <span style={{ fontSize: 11, opacity: 0.65 }}>{cues.length ? `${cues.length} caption line${cues.length === 1 ? '' : 's'} from the spoken lines and captions on the timeline.` : 'No spoken lines or captions on the timeline yet.'}</span>
        </div>

        {/* [remix] sharing, social posting and leads live in the Publish tab (tab id `leads`) */}
        <p className="export-tab__hint" style={{ marginTop: 16 }}>
          Publish an interactive version (forms, buttons), post to social networks and collect leads in the <button type="button" className="mini-btn" data-help="export go to publish" data-testid="export-to-leads" onClick={() => dispatch({ type: 'SET_TAB', tab: 'leads' })}>Publish</button> tab. A plain MP4 can't hold a form, so add a QR end card there to send MP4 viewers to your published link.
        </p>

          </div>
        </div>

        {interrupted && !activeJob && (
          <div className="export-tab__hint" role="alert" data-testid="render-recovery" data-preset={interrupted.preset} data-fps={interrupted.fps} style={{ marginTop: 12, display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <span>A render started {new Date(interrupted.startedAt).toLocaleTimeString()} ({interrupted.preset}, {interrupted.fps} fps) did not finish: the page was closed or crashed. Nothing was saved.</span>
            <button type="button" className="mini-btn" data-testid="render-recover" onClick={recover}>Render again with the same options</button>
            <button type="button" className="mini-btn" data-testid="render-recover-dismiss" onClick={dismissRecovery}>Dismiss</button>
          </div>
        )}

        {latestJob && (
          <div className="export-tab__progress">
            <RenderProgress job={latestJob} onCancel={() => { void cancelRender(); }} onRetry={lastRender.current ? retryRender : undefined} />
            <ExportFileQa job={latestJob} timeline={activeTimeline} assets={state.assets} planSec={totalDuration} />
          </div>
        )}

        {!hasClips && (
          <p className="export-tab__hint" data-testid="export-blocked-hint">
            {blockedReason || 'Add clips to the timeline in the Edit tab before exporting.'}
          </p>
        )}
        {hasClips && blockedReason && (
          <p className="export-tab__hint" data-testid="export-skipped-hint">
            Some clips will be left out: {blockedReason}
          </p>
        )}
      </div>
    </div>
  );
}
