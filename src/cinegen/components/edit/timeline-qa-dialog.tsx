// [remix] Quality check for the Timeline Studio project (opened from the Overlays lane toolbar, and after a Smart Speech line is added).
// It reads every audio, picture and video file the timeline uses, then runs the shared checks (localAI/qa/projectQa.ts) on the real
// timeline: raw {{tokens}} for the contact being previewed, missing files, narration windows and overlaps, measured timing, paid use.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Clip, Timeline } from '@cinegen/types/timeline';
import type { Asset } from '@cinegen/types/project';
import type { OverlayClip } from '@cinegen/types/workspace';
import { QaList, summaryText } from '../../../features/personalization/shared/personalization/guided/QaList';
import { renderBlockers, type AssetProbe } from '../../../features/personalization/shared/personalization/localAI/qa/projectQa';
import type { QaCheck } from '../../../features/personalization/shared/personalization/localAI/qa/speechQa';
import { probeAudio, probeImage, probeVideo } from '../../../features/personalization/shared/personalization/localAI/qa/assetProbe';
import { expectedFromFields } from '../../../features/personalization/shared/personalization/localAI/qa/listenCheck';
import { paidReport, startPaidWatch } from '../../../features/personalization/shared/personalization/localAI/qa/paidWatch';
import { runTimelineQa, timelineFileUrls } from '@cinegen/lib/occ/timeline-qa';
import { usePreviewContact } from '@cinegen/lib/personalize/preview-contact';
// @ts-expect-error plain JS token resolver
import { resolveOverlayText } from '../../../lib/editor/addons/overlayRender.js';
// @ts-expect-error plain JS timing
import { TIMING_MODEL_MB, timingModelCached, buildTtsTiming, transcribeAudioUrl } from '../../../lib/editor/agent/speechTiming.js';

/** Event that opens the dialog after a Smart Speech line was added; it closes itself again when nothing needs attention. */
export const QA_AFTER_ADD_EVENT = 'cinegen:qa-after-add';

interface Props {
  timeline: Timeline;
  assets: readonly Asset[];
  overlays: readonly OverlayClip[];
  setTimeline: (t: Timeline) => void;
  onOpenSpeech: (text?: string) => void;
  onClose: () => void;
  /** Opened by the add path: stays hidden unless something needs attention. */
  afterAdd?: boolean;
}

export function TimelineQaDialog({ timeline, assets, overlays, setTimeline, onOpenSpeech, onClose, afterAdd = false }: Props): React.JSX.Element | null {
  const contact = usePreviewContact();
  const [checks, setChecks] = useState<QaCheck[] | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [note, setNote] = useState('');
  /** What the recogniser heard per narration clip; only valid while the clip's audio and spoken text are unchanged. */
  const [heard, setHeard] = useState<Record<string, { url: string; script: string; text: string }>>({});
  const live = useRef({ timeline, assets, overlays });
  live.current = { timeline, assets, overlays };
  const resolveText = useCallback((t: string) => String(resolveOverlayText(t, contact.profile)), [contact.profile]);
  const heardRef = useRef(heard);
  heardRef.current = heard;
  const resolveRef = useRef(resolveText);
  resolveRef.current = resolveText;

  const compute = useCallback(async () => {
    startPaidWatch();
    const { timeline: tl, assets: as, overlays: ov } = live.current;
    const urls = timelineFileUrls({ timeline: tl, assets: as });
    const next: Record<string, AssetProbe> = {};
    await Promise.all([
      ...urls.audio.map(async (u) => { next[u] = await probeAudio(u); }),
      ...urls.image.map(async (u) => { next[u] = await probeImage(u); }),
      ...urls.video.map(async (u) => { next[u] = await probeVideo(u); }),
    ]);
    const cached = !!(await Promise.resolve(timingModelCached()).catch(() => false));
    const resolve = resolveRef.current;
    const name = resolve('{{firstName}}'), business = resolve('{{businessName}}');
    // the contact's product and service (QA-004): a name the line never says is reported, the same as the guided modal's check
    const known = (v: string) => (v.includes('{{') ? '' : v.trim());
    const product = known(resolve('{{productName}}')), service = known(resolve('{{serviceName}}'));
    const valid: Record<string, string> = {};
    for (const c of tl.clips) {
      const e = heardRef.current[c.id]; const a = as.find((x) => x.id === c.assetId); const t = (c.tts ?? {}) as { text?: string; fallback?: string; personalized?: boolean };
      if (e && a && e.url === a.url && e.script === resolve(String(t.personalized ? (t.fallback || t.text || '') : (t.text || '')))) valid[c.id] = e.text;
    }
    setChecks(runTimelineQa({
      timeline: tl, assets: as, overlays: ov, resolveText: resolve, assetProbes: next, paid: paidReport(), timingCached: cached, timingMB: TIMING_MODEL_MB, heard: valid,
      expectedSpoken: expectedFromFields({ name: name.includes('{{') ? undefined : name, business: business.includes('{{') ? undefined : business, website: resolve('{{website}}').includes('{{') ? undefined : resolve('{{website}}'), cta: resolve('{{callToAction}}').includes('{{') ? undefined : resolve('{{callToAction}}'), offer: resolve('{{offer}}').includes('{{') ? undefined : resolve('{{offer}}'), productService: [product, service].filter(Boolean).join(', '), serviceNames: service ? [service] : [] }),
      recipient: { name: name.includes('{{') ? undefined : name, business: business.includes('{{') ? undefined : business },
    }));
  }, []);

  // checks on open, and again shortly after the timeline, the overlays or the previewed contact change
  useEffect(() => { const t = setTimeout(() => { void compute(); }, 350); return () => clearTimeout(t); }, [compute, timeline, assets, overlays, contact.version, heard]);

  const blockers = checks ? renderBlockers(checks) : null;
  const clear = !!checks && !blockers!.hard.length && !blockers!.soft.length;
  const doneRef = useRef(false);
  useEffect(() => { if (afterAdd && clear && !doneRef.current) { doneRef.current = true; onClose(); } }, [afterAdd, clear, onClose]);
  if (afterAdd && (!checks || clear)) return null;

  const setClip = (id: string, patch: Partial<Clip>) => { const tl = live.current.timeline; setTimeline({ ...tl, clips: tl.clips.map((c) => (c.id === id ? { ...c, ...patch } : c)) }); };
  const collides = (c: Clip, start: number) => live.current.timeline.clips.some((o) => o.id !== c.id && o.trackId === c.trackId && o.startTime < start + c.duration && o.startTime + o.duration > start);
  const run = async (check: QaCheck): Promise<string> => {
    const a = check.action; if (!a) return '';
    const tl = live.current.timeline;
    const clip = (id?: string) => tl.clips.find((c) => c.id === id);
    switch (a.op) {
      case 'removeTrack': { const c = clip(a.target); if (c) setTimeline({ ...tl, clips: tl.clips.filter((x) => x.id !== c.id) }); return 'Removed the clip.'; }
      case 'lowerVolume': { const c = clip(a.target); if (c) setClip(c.id, { volume: Math.max(0.1, Math.round(c.volume * 0.7 * 100) / 100) }); return 'Lowered the volume by 30%.'; }
      case 'moveToStart': { const c = clip(a.target); if (!c) return ''; if (collides(c, 0)) return 'Another clip is already at the start of that track. Move it by hand.'; setClip(c.id, { startTime: 0 }); return 'Moved the clip to the start.'; }
      case 'moveAfter': {
        const [x, y] = (a.target ?? '').split(',').map(clip);
        if (!x || !y) return '';
        const [first, second] = x.startTime <= y.startTime ? [x, y] : [y, x];
        const start = Math.round((first.startTime + first.duration + 0.1) * 100) / 100;
        if (collides(second, start)) return 'There is no room right after the first narration on that track. Move it by hand, or drag it to another audio track.';
        setClip(second.id, { startTime: start });
        return 'The second narration now starts after the first.';
      }
      case 'speakAgain': { const t = (clip(a.target)?.tts ?? {}) as { text?: string }; onClose(); onOpenSpeech(t.text); return ''; }
      case 'listenCheck': {
        const c = clip(a.target); const asset = assets.find((x) => x.id === c?.assetId);
        const t = (c?.tts ?? {}) as { text?: string; fallback?: string; personalized?: boolean; language?: string };
        if (!c || !asset) return '';
        // pressing this button is the consent: its label named the download size first
        const res = await transcribeAudioUrl(asset.url, { language: (t.language || 'en').split('-')[0], confirmDownload: async () => true });
        if (!res) return 'Nothing was checked: the speech recogniser was not downloaded.';
        setHeard((h) => ({ ...h, [c.id]: { url: asset.url, script: resolveText(String(t.personalized ? t.fallback || t.text : t.text)), text: res.text } }));
        return res.text ? `Listened: the recogniser wrote "${res.text.slice(0, 80)}${res.text.length > 80 ? '…' : ''}". The result is in the list above.` : 'The recogniser heard no words in this audio.';
      }
      case 'verifyTiming': {
        const c = clip(a.target); const asset = assets.find((x) => x.id === c?.assetId);
        const t = (c?.tts ?? {}) as { text?: string; fallback?: string; personalized?: boolean; language?: string };
        if (!c || !asset) return '';
        // pressing this button is the consent: its label named the download size first
        const timing = await buildTtsTiming({ url: asset.url, script: resolveText(String(t.personalized ? t.fallback || t.text : t.text)), language: t.language || 'en', confirmDownload: async () => true });
        if (!timing?.verified) return 'The timing could not be measured (the recogniser did not load or heard nothing). The line stays estimated.';
        setClip(c.id, { tts: { ...(c.tts ?? {}), timing } });
        return `Timing measured (${timing.source}, confidence ${Number(timing.confidence).toFixed(2)}).`;
      }
      default: return '';
    }
  };
  const onAction = async (c: QaCheck) => {
    setBusyId(c.id); setNote('');
    try { setNote(await run(c)); } catch (e) { setNote(`Could not do that: ${e instanceof Error ? e.message : String(e)}`); } finally { setBusyId(null); }
  };

  return (
    <div role="dialog" aria-modal="true" aria-label="Quality check" data-testid="timeline-qa" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
      style={{ position: 'fixed', inset: 0, zIndex: 2147483000, background: 'rgba(0,0,0,.6)', display: 'grid', placeItems: 'center', padding: 16 }}>
      <div style={{ background: '#0f1420', color: '#e8ecf4', border: '1px solid rgba(255,255,255,.14)', borderRadius: 14, padding: 16, maxWidth: 720, width: '100%', maxHeight: '88vh', overflow: 'auto', display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <strong style={{ fontSize: 14, flex: 1 }}>Quality check{afterAdd ? ': the speech you just added' : ''}</strong>
          <span data-testid="timeline-qa-summary" style={{ fontSize: 11, opacity: 0.8 }}>{checks ? summaryText(checks) : 'Checking…'}</span>
        </div>
        <div style={{ fontSize: 11, opacity: 0.7 }}>
          {contact.profile ? 'Placeholders are filled with the contact the preview shows.' : 'No contact is selected for the preview, so any {{placeholder}} counts as unfilled.'} Checked against the timeline as it is now.
        </div>
        {checks ? <QaList checks={checks} onAction={onAction} busyId={busyId} idPrefix="tqa" /> : null}
        {note ? <div role="status" data-testid="timeline-qa-note" style={{ fontSize: 11 }}>{note}</div> : null}
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
          <button type="button" data-testid="timeline-qa-recheck" onClick={() => { void compute(); }} style={{ background: 'transparent', color: 'inherit', border: '1px solid rgba(255,255,255,.25)', borderRadius: 8, padding: '6px 12px', cursor: 'pointer' }}>Check again</button>
          <button type="button" data-testid="timeline-qa-close" onClick={onClose} style={{ background: '#2a7fff', color: '#fff', border: 0, borderRadius: 8, padding: '6px 14px', cursor: 'pointer' }}>Close</button>
        </div>
      </div>
    </div>
  );
}
