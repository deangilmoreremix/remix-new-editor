// [remix] Quality check of the FINISHED file in the Timeline Editor's Export tab: the rendered video is read back (container, streams,
// codecs, length against the timeline, black frames, silent or clipped audio) and, on request, listened to with the speech recogniser and
// compared with the narration's script. Same checks as the Personalization Modal's export panel (localAI/qa/speechQa.ts exportChecks).
import { useEffect, useState } from 'react';
import type { ExportJob } from '@cinegen/types/export';
import type { Timeline } from '@cinegen/types/timeline';
import type { Asset } from '@cinegen/types/project';
import { QaList, summaryText } from '../../../features/personalization/shared/personalization/guided/QaList';
import { exportChecks, type QaCheck } from '../../../features/personalization/shared/personalization/localAI/qa/speechQa';
import { probeExport } from '../../../features/personalization/shared/personalization/localAI/qa/probeExport';
import { listenCheck, LISTEN_MODEL_MB } from '../../../features/personalization/shared/personalization/localAI/qa/listenCheck';
import { paidCheck } from '../../../features/personalization/shared/personalization/localAI/qa/projectQa';
import { paidReport, startPaidWatch } from '../../../features/personalization/shared/personalization/localAI/qa/paidWatch';

interface Props { job: ExportJob; timeline: Timeline; assets: readonly Asset[]; planSec: number }

/** The narration the file should contain: every Smart Speech clip's spoken text in time order (clips still holding {{tokens}} are left out: they differ per contact). */
export function narrationOf(timeline: Timeline, assets: readonly Asset[]): { script: string; language: string } | null {
  const clips = timeline.clips.filter((c) => c.tts && assets.find((a) => a.id === c.assetId)?.type === 'audio').sort((a, b) => a.startTime - b.startTime);
  const lines = clips.map((c) => { const t = c.tts as { text?: string; fallback?: string; personalized?: boolean; language?: string }; return { text: String(t.personalized ? t.fallback || t.text || '' : t.text || '').trim(), language: t.language || 'en' }; }).filter((l) => l.text && !/\{\{/.test(l.text));
  return lines.length ? { script: lines.map((l) => l.text).join(' '), language: lines[0].language } : null;
}

export function ExportFileQa({ job, timeline, assets, planSec }: Props): React.JSX.Element | null {
  const [checks, setChecks] = useState<QaCheck[] | null>(null);
  const [listened, setListened] = useState<QaCheck[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const url = job.status === 'complete' && !job.total ? job.outputUrl : undefined;
  const narration = narrationOf(timeline, assets);
  const audioExpected = timeline.clips.some((c) => assets.find((a) => a.id === c.assetId)?.type === 'audio' || assets.find((a) => a.id === c.assetId)?.type === 'video');

  useEffect(() => {
    setChecks(null); setListened(null); setNote('');
    if (!url) return;
    let alive = true;
    startPaidWatch();
    void (async () => {
      let probe = null;
      try { probe = await probeExport(await (await fetch(url)).blob()); } catch { probe = null; }
      if (alive) setChecks([...exportChecks({ probe, planSec, audioExpected }), paidCheck(paidReport())]);
    })();
    return () => { alive = false; };
  }, [url, planSec, audioExpected]);

  if (!url) return null;
  const rows: QaCheck[] = [
    ...(checks ?? []),
    ...(listened ?? (narration && checks ? [{ id: 'exportHeard', label: 'Spoken words in the finished video', status: 'not-checked', detail: 'Nobody has listened to the finished file yet, so what it says is not confirmed.', fix: 'Listen to the exported file and compare it with the narration script.', action: { kind: 'verify', op: 'listenExport', label: `Listen and check the video (downloads Whisper if needed, ${LISTEN_MODEL_MB} MB)`, sizeMB: LISTEN_MODEL_MB } } as QaCheck] : [])),
  ];
  const onAction = async (c: QaCheck) => {
    if (c.action?.op !== 'listenExport' || !narration) return;
    setBusy(true); setNote('');
    try {
      // pressing this button is the consent: its label named the download size first
      const res = await listenCheck({ url, script: narration.script, language: narration.language, label: 'Finished video', idSuffix: 'export', confirmDownload: async () => true });
      if (!res) setNote('Nothing was checked: the speech recogniser was not downloaded.');
      else { setListened(res.checks); setNote(`The recogniser heard: "${res.heard.slice(0, 120)}${res.heard.length > 120 ? '…' : ''}"`); }
    } catch (e) { setNote(`Could not do that: ${e instanceof Error ? e.message : String(e)}`); } finally { setBusy(false); }
  };
  return (
    <div data-testid="timeline-export-qa" data-ok={checks ? String(!checks.some((c) => c.status === 'fail')) : 'pending'} style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 5, fontSize: 12 }}>
      <div style={{ fontWeight: 600 }}>Checked the finished video <span data-testid="timeline-export-qa-summary" style={{ fontWeight: 400, opacity: 0.75 }}>{checks ? summaryText(rows) : 'Reading the file…'}</span></div>
      <div style={{ opacity: 0.7 }}>Read back from the exported file itself, not from the timeline.</div>
      {checks ? <QaList checks={rows} onAction={(c) => { void onAction(c); }} busyId={busy ? 'exportHeard' : null} idPrefix="tl-export-qa" /> : null}
      {note ? <div role="status" data-testid="timeline-export-qa-note">{note}</div> : null}
    </div>
  );
}
