// [remix] One video per contact, from the Export tab: each contact's name, business and images in the overlays, one file each.
// The batch (sequential, a failed contact never stops the rest, cancel, unique file names, a summary) is the shared
// src/lib/personalization/batchExport.js; the render is the same web export the single "Render" button uses.
import { useRef, useState } from 'react';
import { usePersonalization } from '@cinegen/hooks/use-personalization';
import { toast } from '@cinegen/lib/personalization/service';
// @ts-expect-error plain JS batch orchestration shared with the classic editor
import { runBatch, uniqueFileName, summarizeBatch } from '../../../lib/personalization/batchExport.js';
// @ts-expect-error plain JS contact store
import * as contactStore from '../../../lib/contactStore.js';

type Args = Record<string, unknown>;
interface Props { hasClips: boolean; exportArgs: (preset: 'draft' | 'standard' | 'high', fps: 24 | 30 | 60) => Args }
interface Job { status: string; progress: number; error?: string }

const btn = { background: 'transparent', color: 'inherit', border: '1px solid var(--border-medium, rgba(255,255,255,.18))', borderRadius: 8, fontSize: 12, padding: '6px 10px', cursor: 'pointer' } as const;

async function renderContact(args: Args, onProgress: (p: number) => void, signal?: AbortSignal) {
  const first = (await window.electronAPI.export.start(args)) as Job & { id: string };
  let job: Job = first;
  while (job.status === 'queued' || job.status === 'rendering') {
    if (signal?.aborted) throw Object.assign(new Error('Cancelled'), { name: 'AbortError' });
    onProgress(job.progress / 100);
    await new Promise((r) => setTimeout(r, 1000));
    job = (await window.electronAPI.export.poll(first.id)) as Job;
  }
  if (job.status === 'failed') throw new Error(job.error || 'The render failed');
}

export function PersonalizedExport({ hasClips, exportArgs }: Props) {
  const { contacts } = usePersonalization();
  const [preset, setPreset] = useState<'draft' | 'standard' | 'high'>('standard');
  const [run, setRun] = useState<{ pct: number; message: string } | null>(null);
  const abort = useRef<AbortController | null>(null);
  if (contacts.length < 1) return null;

  const start = async () => {
    const ctl = (abort.current = new AbortController());
    const used = new Set<string>();
    setRun({ pct: 0, message: 'Starting…' });
    try {
      const outcome = await runBatch(contacts, async (c: { id: string; name: string }, ctx: { onProgress: (p: number) => void }) => {
        const profile = contactStore.getProfile(c.id);
        if (!profile) throw new Error('No saved details for this contact');
        const fileName = uniqueFileName(`Timeline - ${c.name}`, used, 'mp4');
        await renderContact({ ...exportArgs(preset, 30), profile, fileName }, ctx.onProgress, ctl.signal);
        return fileName;
      }, {
        signal: ctl.signal,
        onProgress: (overall: number, info: { index: number; total: number; item: { name: string } }) => setRun({ pct: Math.round(overall * 100), message: `${Math.min(info.index + 1, info.total)} of ${info.total} · ${info.item.name}` }),
      });
      toast(summarizeBatch(outcome, { noun: 'video', verb: 'Exported' }));
    } finally {
      abort.current = null;
      setRun(null);
    }
  };

  return (
    <div data-testid="personalized-export" style={{ display: 'flex', gap: 8, marginTop: 12, alignItems: 'center', flexWrap: 'wrap' }}>
      {run ? (
        <>
          <progress value={run.pct} max={100} /><span style={{ fontSize: 12 }}>{run.message}</span>
          <button type="button" style={btn} onClick={() => abort.current?.abort()}>Cancel</button>
        </>
      ) : (
        <>
          <select aria-label="Quality for each contact's video" value={preset} onChange={(e) => setPreset(e.target.value as typeof preset)} style={btn}>
            <option value="draft">720p</option><option value="standard">1080p</option><option value="high">4K</option>
          </select>
          <button type="button" data-testid="export-per-contact" disabled={!hasClips} style={btn} onClick={() => void start()}>One video per contact ({contacts.length})</button>
          <span style={{ fontSize: 11, opacity: 0.65 }}>Each file uses that contact's name, business and images.</span>
        </>
      )}
    </div>
  );
}
