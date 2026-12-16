'use client';

/**
 * The Free Practice briefing: what another studio (Lead Finder, Scrapling, Asset Finder, a personalized video) already knew about the
 * business, with every fact labelled as DISCOVERED (read from the business's own website/listing) or an AI-GENERATED ASSUMPTION.
 * Also hosts the local "Generate Sales Pitch", "Practice Handling Objections" and "Transfer Script to Teleprompter" actions.
 * Nothing here makes a request or contacts the business: it is rehearsal material only.
 */
import React, { useMemo, useState } from 'react';
import { PROVENANCE_LABEL, type PracticeBriefing } from '../../lib/smartsales/briefing';
import { generatePitch, relevantObjectionIds } from '../../lib/smartsales/pitch';
import { transferScriptToTeleprompter, VIDEO_OUTREACH_ROUTE, type TransferResult } from '../../lib/smartsales/teleprompterTransfer';
import {
  HANDOFF_TARGETS, imageTextFrom, pageCopyFrom, pitchFor, saveSalesHandoff, thumbnailPromptFrom, videoScriptFrom,
} from '../../lib/smartsales/handoffs';
import { writeHandoff } from '../../features/personalization/shared/crossStudio';
import { OBJECTIONS } from '../../data/smartsales/industries.js';

const OBJ = OBJECTIONS as unknown as Array<{ id: string; label: string }>;
const btn = 'rounded-lg border border-white/15 bg-white/[0.04] px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/10';

export interface PracticeBriefingPanelProps {
  briefing: PracticeBriefing;
  /** Opens Free Practice preloaded with this industry and objection (parent updates the practice context). */
  onPracticeObjection: (objectionId: string) => void;
  onDismiss: () => void;
  /** Start with the pitch open (`?intent=pitch`). */
  showPitch?: boolean;
  /** Injected in tests. */
  copy?: (text: string) => Promise<void> | void;
  transfer?: (script: string, meta: { businessName?: string; businessId?: string; industryId?: string }) => TransferResult;
}

export function PracticeBriefingPanel({ briefing, onPracticeObjection, onDismiss, showPitch = false, copy, transfer = transferScriptToTeleprompter }: PracticeBriefingPanelProps) {
  const [pitchOpen, setPitchOpen] = useState(showPitch);
  const [note, setNote] = useState<string | null>(null);
  const [transferred, setTransferred] = useState<TransferResult | null>(null);
  const [sent, setSent] = useState<{ kind: 'video-script' | 'page-copy' | 'image-text' | 'thumbnail'; text: string } | null>(null);
  const pitch = useMemo(
    () => (pitchOpen ? generatePitch({ businessName: briefing.businessName, industryId: briefing.industryId, category: briefing.category, facts: briefing.facts, videoTitle: briefing.videoTitle }) : null),
    [pitchOpen, briefing],
  );
  const ranked = useMemo(() => relevantObjectionIds(briefing), [briefing]);
  const discovered = briefing.facts.filter((f) => f.provenance === 'discovered');
  const assumed = briefing.facts.filter((f) => f.provenance === 'assumed');
  const shownAssumptions = [...assumed, ...(pitch ? pitch.assumptions : [])];

  const doCopy = async () => {
    if (!pitch) return;
    try {
      await (copy ? copy(pitch.text) : navigator.clipboard.writeText(pitch.text));
      setNote('Copied the pitch.');
    } catch { setNote('Could not copy. Select the text and copy it by hand.'); }
  };
  const doTransfer = () => {
    if (!pitch) return;
    const result = transfer(pitch.spoken, { businessName: briefing.businessName, businessId: briefing.businessId, industryId: pitch.industryId ?? undefined });
    setTransferred(result);
    setNote(result.ok ? (result.truncated ? 'Sent to the teleprompter (shortened to fit).' : 'Sent to the teleprompter.') : 'Nothing to send.');
  };

  // Sales preparation -> personalized video creation. Each action saves ONE local slot (text only, with provenance) that the receiving
  // studio reads and clears; nothing is requested, recorded or sent to the business.
  const handOff = (kind: 'video-script' | 'page-copy' | 'image-text' | 'thumbnail') => {
    const p = pitchFor(briefing);
    let ok = false;
    if (kind === 'video-script') ok = !!saveSalesHandoff(videoScriptFrom(briefing, p));
    else if (kind === 'page-copy') ok = !!saveSalesHandoff(pageCopyFrom(briefing, p));
    else if (kind === 'image-text') ok = !!saveSalesHandoff(imageTextFrom(briefing, p));
    else {
      writeHandoff({
        version: 1, target: 'thumbnail-studio', from: 'smartsales', projectName: briefing.businessName, aspectRatio: '16:9', episodeDuration: 0,
        videoUrl: null, referenceImageUrl: null, characterNames: [], shots: [], combinedPrompt: thumbnailPromptFrom(briefing, p), firstFrameUrl: null,
        metadata: { businessId: briefing.businessId ?? null, provenance: 'ai-generated-from-pitch' }, createdAt: new Date().toISOString(),
      });
      ok = true;
    }
    setSent(ok ? { kind, text: kind === 'video-script' ? 'Script ready: open Personalize, Spoken personalization.' : kind === 'page-copy' ? 'Page copy ready in Video Pages.' : kind === 'image-text' ? 'Wording ready: open Personalize, Suggest wording.' : 'Prompt ready in Thumbnail Studio.' } : { kind, text: 'Could not save the hand-off: browser storage is blocked.' });
    if (ok && kind === 'page-copy' && typeof window !== 'undefined') void import('../../lib/landingPages/pickerModal.js').then((m) => m.openLandingPagePicker({})).catch(() => undefined);
  };

  return (
    <section data-testid="practice-briefing" aria-label="Practice briefing" className="mx-auto mb-4 max-w-3xl rounded-2xl border border-white/10 bg-[#12131a] p-4 text-sm text-white">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-bold">Practice briefing: {briefing.businessName}</h2>
          <p className="text-xs text-white/60">
            {briefing.industryId ? 'Industry matched for practice' : 'No practice industry matched. Pick one below.'}
            {briefing.videoTitle ? ` · Video: ${briefing.videoTitle}` : ''}
          </p>
        </div>
        <button type="button" onClick={onDismiss} className="text-xs text-white/50 hover:text-white" aria-label="Dismiss briefing">Dismiss</button>
      </div>

      <p data-testid="practice-only-note" className="mt-2 rounded-lg bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
        Practice only. No one is contacted: no email, call, text or outreach is sent to this business.
      </p>

      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <div data-provenance="discovered">
          <h3 className="mb-1 text-xs font-bold uppercase tracking-wide text-emerald-300">{PROVENANCE_LABEL.discovered}</h3>
          {discovered.length ? (
            <ul className="list-disc space-y-1 pl-4 text-xs text-white/80">
              {discovered.map((f) => <li key={f.text}>{f.text}{f.from ? <span className="text-white/40"> ({f.from})</span> : null}</li>)}
            </ul>
          ) : <p className="text-xs text-white/50">Nothing was discovered for this business yet.</p>}
        </div>
        <div data-provenance="assumed">
          <h3 className="mb-1 text-xs font-bold uppercase tracking-wide text-amber-300">{PROVENANCE_LABEL.assumed}</h3>
          {shownAssumptions.length ? (
            <ul className="list-disc space-y-1 pl-4 text-xs text-white/70">{shownAssumptions.map((f) => <li key={f.text}>{f.text}</li>)}</ul>
          ) : <p className="text-xs text-white/50">Generate the pitch to see the assumptions it makes. Test them on the call.</p>}
        </div>
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" data-action="generate-pitch" className={btn} onClick={() => { setPitchOpen((v) => !v); setNote(null); setTransferred(null); }}>
          {pitchOpen ? 'Hide Sales Pitch' : 'Generate Sales Pitch'}
        </button>
        <button type="button" data-action="practice-objections" className={btn} onClick={() => ranked[0] && onPracticeObjection(ranked[0])}>
          Practice Handling Objections
        </button>
      </div>
      <div data-testid="relevant-objections" className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px] text-white/60">
        Most relevant objections:
        {ranked.map((id) => (
          <button key={id} type="button" data-objection={id} onClick={() => onPracticeObjection(id)} className="rounded-full border border-white/15 px-2 py-0.5 hover:bg-white/10">
            {OBJ.find((o) => o.id === id)?.label ?? id}
          </button>
        ))}
      </div>

      <div data-testid="video-handoffs" className="mt-3 rounded-xl border border-white/10 bg-black/20 p-3">
        <h3 className="text-xs font-bold uppercase tracking-wide text-white/70">Take this preparation into a personalized video</h3>
        <p className="mt-1 text-[11px] text-white/50">Uses the facts already found for this business: no new search. The wording states no fact the business did not publish, and nothing is sent to anyone.</p>
        <div className="mt-2 flex flex-wrap gap-2">
          <button type="button" data-action="handoff-video-script" className={btn} onClick={() => handOff('video-script')}>Use as video script</button>
          <button type="button" data-action="handoff-page-copy" className={btn} onClick={() => handOff('page-copy')}>Use as Video Pages copy</button>
          <button type="button" data-action="handoff-image-text" className={btn} onClick={() => handOff('image-text')}>Use as image / thumbnail wording</button>
          <button type="button" data-action="handoff-thumbnail" className={btn} onClick={() => handOff('thumbnail')}>Make a thumbnail</button>
        </div>
        {sent && (
          <p role="status" data-testid="handoff-status" className="mt-2 text-xs text-white/70">
            {sent.text}{' '}
            <a data-testid="handoff-open" href={HANDOFF_TARGETS[sent.kind].route} className="text-[#d9ff00] underline">Open {HANDOFF_TARGETS[sent.kind].label}</a>
          </p>
        )}
      </div>

      {pitch && (
        <div data-testid="sales-pitch" className="mt-3 rounded-xl border border-white/10 bg-black/30 p-3">
          <p className="mb-2 text-[11px] text-white/50">Written on this device from the facts above. No AI credits used, no network request.</p>
          <pre className="whitespace-pre-wrap text-xs leading-relaxed text-white/85">{pitch.text}</pre>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button type="button" data-action="copy-pitch" className={btn} onClick={doCopy}>Copy pitch</button>
            <button type="button" data-action="transfer-teleprompter" className={btn} onClick={doTransfer}>Transfer Script to Teleprompter</button>
            {transferred?.ok && <a data-testid="open-outreach" href={VIDEO_OUTREACH_ROUTE} className="text-xs text-[#d9ff00] underline">Open Video Outreach to record with it</a>}
            {note && <span role="status" className="text-xs text-white/60">{note}</span>}
          </div>
        </div>
      )}
    </section>
  );
}
