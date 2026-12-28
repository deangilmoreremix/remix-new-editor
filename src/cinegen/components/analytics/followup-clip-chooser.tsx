// [remix] "Choose clips for this follow-up": shown when Create follow-up is pressed in the CineGen Analytics tab. The ranked template
// library clips for the interest are offered (the best three picked); the owner can drop a pick, add an alternate (1 to 3 clips),
// include clips with a logo or watermark, or keep their own footage instead. Each clip has a Preview button that plays it in place
// (one at a time, muted). Nothing is created here: it hands the choice back.
import { useEffect, useMemo, useRef, useState } from 'react';
import { ModalShell } from '../ui/modal-shell';
import { CANDIDATE_LIMIT, MAX_TEMPLATE_CLIPS, rankTemplateClips, type LibraryClip, type MatchOptions } from '@cinegen/lib/leads/followup-templates';
import '../../styles/followup-clip-chooser.css';

export interface ClipChooserProps {
  brief: { interest?: unknown; interestType?: unknown };
  interestMap: unknown;
  orientation?: MatchOptions['orientation'];
  /** Test seam: a library other than the bundled one. */
  library?: LibraryClip[];
  /** The chosen library clip ids in order (1 to 3). */
  onCreate: (clipIds: string[]) => void;
  /** Keep the owner's own footage (the sections mapped to the interest) instead of library clips. */
  onUseOwnFootage: () => void;
  onCancel: () => void;
}

const seconds = (d: number | null) => (d == null ? '' : `${Math.round(d)} s`);
const top = (c: LibraryClip[]) => c.slice(0, MAX_TEMPLATE_CLIPS).map((x) => x.id);

type CardProps = { clip: LibraryClip; action: string; label: string; onAction: () => void; testId: string; disabled?: boolean; previewing: boolean; failed: boolean; onPreview: () => void; onPreviewError: () => void };

function ClipCard({ clip, action, label, onAction, testId, disabled, previewing, failed, onPreview, onPreviewError }: CardProps) {
  const poster = clip.posterSrc ?? undefined;
  return (
    <li className={`cg-fclips__card${previewing ? ' cg-fclips__card--preview' : ''}`} data-testid={testId}>
      {previewing
        ? <video className="cg-fclips__video" data-testid="followup-preview-video" src={clip.videoSrc} poster={poster} aria-label={`Preview of ${clip.title}`} controls autoPlay muted loop playsInline preload="metadata" onError={onPreviewError} />
        : clip.posterSrc ? <img className="cg-fclips__poster" src={clip.posterSrc} alt="" loading="lazy" /> : <span className="cg-fclips__poster cg-fclips__poster--none" aria-hidden="true" />}
      <span className="cg-fclips__meta">
        <span className="cg-fclips__title">{clip.title}</span>
        <span className="cg-fclips__dur">{seconds(clip.duration)}{clip.branding === 'logo' ? ' · logo' : ''}</span>
        {failed && <span className="cg-fclips__dur cg-fclips__err" role="status">Preview could not load.</span>}
      </span>
      <button type="button" className="cg-fclips__act cg-fclips__act--preview" aria-label={`${previewing ? 'Stop preview of' : 'Preview'} ${clip.title}`} aria-pressed={previewing} data-help="followup clips preview" data-testid={`followup-preview-${clip.id}`} onClick={onPreview}>{previewing ? 'Stop' : 'Preview'}</button>
      <button type="button" className="cg-fclips__act" data-action="" aria-label={label} data-help={action} disabled={disabled} onClick={onAction}>{action === 'followup clips remove' ? 'Remove' : 'Add'}</button>
    </li>
  );
}

export function FollowupClipChooser({ brief, interestMap, orientation, library, onCreate, onUseOwnFootage, onCancel }: ClipChooserProps) {
  const [branded, setBranded] = useState(false);
  // Every clip the current filter allows, best first. Only the top CANDIDATE_LIMIT are offered as alternates, but a pick stays valid
  // (and shown) whenever the filter allows it, even when it ranks below that limit.
  const pool = useMemo(() => rankTemplateClips(brief, interestMap, { orientation, allowBranded: branded, library, limit: Number.MAX_SAFE_INTEGER }), [brief, interestMap, orientation, branded, library]);
  const [pickIds, setPickIds] = useState<string[]>(() => top(rankTemplateClips(brief, interestMap, { orientation, library })));
  const byId = new Map(pool.map((c) => [c.id, c]));
  const picks = pickIds.map((id) => byId.get(id)).filter((c): c is LibraryClip => !!c);
  const alternates = pool.slice(0, CANDIDATE_LIMIT).filter((c) => !pickIds.includes(c.id));
  const full = picks.length >= MAX_TEMPLATE_CLIPS;
  const [previewId, setPreviewId] = useState<string | null>(null); // the one clip playing in place
  const [failedIds, setFailedIds] = useState<string[]>([]);
  const previewProps = (id: string) => ({
    previewing: previewId === id,
    failed: failedIds.includes(id),
    onPreview: () => { setFailedIds((f) => f.filter((x) => x !== id)); setPreviewId((p) => (p === id ? null : id)); },
    onPreviewError: () => { setFailedIds((f) => (f.includes(id) ? f : [...f, id])); setPreviewId((p) => (p === id ? null : p)); },
  });
  const focusAfter = useRef<string | null>(null); // the testid of the card whose button gets focus once the lists have re-rendered
  useEffect(() => {
    if (!focusAfter.current) return;
    document.querySelector<HTMLElement>(`[data-testid="${focusAfter.current}"] button[data-action]`)?.focus();
    focusAfter.current = null;
  }, [pickIds]);
  const toggleBranded = (on: boolean) => {
    setBranded(on);
    // Keep the owner's picks the new filter still allows (in their order), then backfill from the new ranking.
    const ranked = rankTemplateClips(brief, interestMap, { orientation, allowBranded: on, library, limit: Number.MAX_SAFE_INTEGER }).map((c) => c.id);
    const kept = pickIds.filter((id) => ranked.includes(id));
    setPickIds([...kept, ...ranked.filter((id) => !kept.includes(id))].slice(0, MAX_TEMPLATE_CLIPS));
  };

  return (
    <ModalShell title="Choose clips for this follow-up" subtitle={`Library clips that fit "${String(brief.interest ?? '')}". Up to ${MAX_TEMPLATE_CLIPS}, each cut to 6 seconds.`} width={640} onClose={onCancel} closeLabel="Cancel follow-up" testId="followup-clip-chooser"
      footer={(
        <div className="cg-fclips__footer">
          <button type="button" className="cg-fclips__ghost" data-help="followup clips own footage" data-testid="followup-own-footage" onClick={onUseOwnFootage}>Use my own footage instead</button>
          <span className="cg-fclips__spacer" />
          <button type="button" className="cg-fclips__ghost" data-help="followup clips cancel" data-testid="followup-clips-cancel" onClick={onCancel}>Cancel</button>
          <button type="button" className="cg-fclips__primary" data-help="followup clips create" data-testid="followup-clips-create" disabled={!picks.length} onClick={() => onCreate(picks.map((c) => c.id))}>Create follow-up</button>
        </div>
      )}>
      <div className="cg-fclips">
        <h3 className="cg-fclips__h">Your picks ({picks.length} of {MAX_TEMPLATE_CLIPS})</h3>
        {picks.length ? (
          <ol className="cg-fclips__list" aria-label="Picked clips" data-testid="followup-picks">
            {picks.map((c) => <ClipCard key={c.id} clip={c} action="followup clips remove" label={`Remove ${c.title}`} testId={`followup-pick-${c.id}`} disabled={picks.length <= 1} {...previewProps(c.id)} onAction={() => { if (pickIds.length > 1) { focusAfter.current = `followup-alt-${c.id}`; setPickIds((p) => p.filter((id) => id !== c.id)); } }} />)}
          </ol>
        ) : <p className="cg-fclips__note">No clips picked. Add one below, or use your own footage.</p>}
        {picks.length === 1 && <p className="cg-fclips__note">One clip is the minimum.</p>}
        <label className="cg-fclips__check"><input type="checkbox" checked={branded} onChange={(e) => toggleBranded(e.target.checked)} data-testid="followup-branded" /> Include clips with a logo or watermark</label>
        <h3 className="cg-fclips__h">Alternates</h3>
        {alternates.length ? (
          <ul className="cg-fclips__list" aria-label="Alternate clips" data-testid="followup-alternates">
            {alternates.map((c) => <ClipCard key={c.id} clip={c} action="followup clips add" label={full ? `Add ${c.title} (remove a pick first)` : `Add ${c.title}`} testId={`followup-alt-${c.id}`} disabled={full} {...previewProps(c.id)} onAction={() => { if (!full) { focusAfter.current = `followup-pick-${c.id}`; setPickIds((p) => [...p, c.id]); } }} />)}
          </ul>
        ) : <p className="cg-fclips__note">No more matching clips.</p>}
        {full && alternates.length > 0 && <p className="cg-fclips__note">Remove a pick to add another clip.</p>}
      </div>
    </ModalShell>
  );
}
