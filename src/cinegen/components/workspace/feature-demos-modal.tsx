// [remix] "Watch demos": the Timeline Editor's feature demo clips (src/data/timelineClips.json, one short screen recording per
// feature, served from /timeline-demo/) in a dialog inside the editor. Pick a clip on the left, watch it on the right. The same clips
// are on the landing page, the guide page, the Academy lesson and in the hover help, all read from the one manifest.
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ModalShell } from '../ui/modal-shell';
// @ts-expect-error plain JS data module
import { allClips, formatClipDuration } from '../../../lib/timelineClips.js';

/** Window event that opens the dialog from anywhere in the editor (the same pattern as the Add to timeline window). */
export const OPEN_FEATURE_DEMOS_EVENT = 'cinegen:open-feature-demos';

export const LESSON_HREF = '/academy/track/02-ai-filmmaking/lesson/02-ai-filmmaking::timeline-editor-feature-tour';
export const GUIDE_HREF = '/studios/timeline-editor/';

interface Clip { id: string; title: string; summary: string; seconds: number; video: string; poster: string }

const FOCUSABLE = 'a[href],button:not([disabled]),video[controls],[tabindex]:not([tabindex="-1"])';

export function FeatureDemosModal({ onClose }: { onClose: () => void }) {
  const clips = allClips() as Clip[];
  const [selected, setSelected] = useState(clips[0]?.id ?? '');
  const videoRef = useRef<HTMLVideoElement>(null);
  const clip = clips.find((c) => c.id === selected) ?? clips[0];

  // Keep the editor's shortcuts (Space, B, V, ...) from acting behind the dialog, and trap Tab inside it.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') return; // ModalShell closes on Escape
      const dialog = document.querySelector('[data-testid="feature-demos-modal"]');
      const inside = dialog?.contains(e.target as Node);
      if (e.key === 'Tab' && dialog && inside) {
        const items = Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE));
        if (items.length) {
          const first = items[0];
          const last = items[items.length - 1];
          if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
          else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
        }
      }
      if (e.key !== 'Tab' && inside) e.stopPropagation();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);

  // A newly chosen clip starts playing: the viewer just asked for it.
  useEffect(() => { void videoRef.current?.play?.()?.catch?.(() => {}); }, [selected]);

  if (!clip) return null;
  return createPortal(
    <div style={{ display: 'contents' }} onKeyDown={(e) => e.stopPropagation()} onClick={(e) => { if ((e.target as HTMLElement).closest('.cg-modal')) e.stopPropagation(); }}>
      <ModalShell
        title="Feature demos"
        subtitle={`${clips.length} short screen recordings made in the real editor, one per feature. Most are silent with captions; some of the earlier ones include narration.`}
        ariaLabel="Feature demos"
        closeLabel="Close feature demos"
        width={1040}
        testId="feature-demos-modal"
        onClose={onClose}
        footer={(
          <>
            <a className="cg-btn cg-btn--sm" href={GUIDE_HREF} target="_blank" rel="noopener noreferrer">Read the guide</a>
            <a className="cg-btn cg-btn--sm" href={LESSON_HREF} target="_blank" rel="noopener noreferrer">Open the lesson</a>
          </>
        )}
      >
        <div style={{ display: 'grid', gridTemplateColumns: '260px 1fr', gap: 16, minHeight: 0 }}>
          <ul role="list" aria-label="Demo clips" style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 8, maxHeight: '60vh', overflowY: 'auto' }}>
            {clips.map((c) => (
              <li key={c.id}>
                <button
                  type="button"
                  data-testid={`feature-demo-${c.id}`}
                  data-help="workspace demo clip"
                  aria-pressed={c.id === clip.id}
                  onClick={() => setSelected(c.id)}
                  className="cg-btn"
                  style={{ display: 'flex', gap: 8, alignItems: 'center', width: '100%', textAlign: 'left', padding: 6, outline: c.id === clip.id ? '2px solid var(--accent, #d9ff00)' : undefined }}
                >
                  <img src={c.poster} alt="" loading="lazy" style={{ width: 72, aspectRatio: '16 / 9', objectFit: 'cover', borderRadius: 4, background: '#000', flexShrink: 0 }} />
                  <span style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
                    <span style={{ fontSize: 12, fontWeight: 600 }}>{c.title}</span>
                    <span style={{ fontSize: 11, opacity: 0.6 }}>{formatClipDuration(c.seconds)}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <div style={{ minWidth: 0 }}>
            <video
              key={clip.id}
              ref={videoRef}
              data-testid="feature-demo-player"
              controls
              playsInline
              preload="metadata"
              poster={clip.poster}
              src={clip.video}
              aria-label={`${clip.title} demo video`}
              style={{ width: '100%', aspectRatio: '16 / 9', background: '#000', borderRadius: 8, display: 'block' }}
            />
            <h3 style={{ margin: '12px 0 4px', fontSize: 15 }}>{clip.title} <span style={{ fontSize: 12, opacity: 0.6, fontWeight: 400 }}>{formatClipDuration(clip.seconds)}</span></h3>
            <p style={{ margin: 0, fontSize: 13, opacity: 0.8, lineHeight: 1.5 }}>{clip.summary}</p>
          </div>
        </div>
      </ModalShell>
    </div>,
    document.body,
  );
}
