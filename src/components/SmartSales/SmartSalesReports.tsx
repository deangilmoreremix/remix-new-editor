'use client';

/**
 * SmartSales AI reports: open any saved practice session to see its coaching evidence, hear the recording, and download
 * the transcript (.txt), a PDF report or a CSV. Also the place to export, import or clear everything saved on this device.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { METRIC_IDS, formatTime, type CoachingReport, type SessionTurn } from './CoachingEngine';
import { sessionPdf, sessionsToCsv, transcriptToText, type SessionRecord } from '../../lib/smartsales/reports';
import { ScoreBar } from './charts';
import type { StoredScore } from './sessionData';
import type { QuotaEstimate } from './Storage';
import { useSessionRecords, useSmartSalesStorage } from './useSmartSalesStorage';

export interface SmartSalesReportsProps { customerId: string; /** Called after a delete/import/clear so a parent can refresh. */ onChange?: () => void; selectedId?: string }

export function download(name: string, data: BlobPart, type: string) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement('a');
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
const label = (r: SessionRecord) => `${new Date(r.startedAt).toLocaleString()} · ${r.industryName || r.industryId || 'Practice'} · ${r.overall}/100`;
const btn = 'rounded-full border border-white/20 px-3 py-1.5 text-xs font-bold text-white/80 hover:border-white/40 hover:text-white disabled:cursor-not-allowed disabled:opacity-40';

export function SmartSalesReports({ customerId, onChange, selectedId }: SmartSalesReportsProps) {
  const { storage, error: storageError } = useSmartSalesStorage(customerId);
  const { records, loading, error, reload } = useSessionRecords(storage);
  const [id, setId] = useState<string | null>(selectedId || null);
  const [report, setReport] = useState<CoachingReport | null>(null);
  const [turns, setTurns] = useState<SessionTurn[]>([]);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [quota, setQuota] = useState<QuotaEstimate | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);

  useEffect(() => { if (selectedId) setId(selectedId); }, [selectedId]);
  useEffect(() => { if (!id && records.length) setId(records[0].id); if (id && records.length && !records.some((r) => r.id === id)) setId(records[0].id); }, [records, id]);
  useEffect(() => { storage?.estimateQuota().then(setQuota).catch(() => undefined); }, [storage, records.length]);

  useEffect(() => {
    let cancelled = false, url: string | null = null;
    setReport(null); setTurns([]); setAudioUrl(null);
    if (!storage || !id) return;
    (async () => {
      const [sc, tr, rec] = await Promise.all([storage.getScore<StoredScore>(id), storage.getTranscript(id), storage.getRecording(id)]);
      if (cancelled) return;
      setReport(sc?.report || null); setTurns((tr as SessionTurn[]) || []);
      if (rec) { url = URL.createObjectURL(rec.blob); setAudioUrl(url); }
    })().catch(() => { if (!cancelled) setMsg('That session could not be opened.'); });
    return () => { cancelled = true; if (url) URL.revokeObjectURL(url); };
  }, [storage, id]);

  const record = useMemo(() => records.find((r) => r.id === id) || null, [records, id]);
  const changed = () => { reload(); onChange?.(); };
  const stamp = record ? new Date(record.startedAt).toISOString().slice(0, 10) : 'session';

  const del = async () => {
    if (!storage || !record || !window.confirm('Delete this session, its transcript and recording from this device?')) return;
    await storage.deleteSession(record.id); setMsg('Session deleted.'); changed();
  };
  const exportAll = async () => {
    if (!storage) return;
    download(`smartsales-export-${new Date().toISOString().slice(0, 10)}.json`, await storage.exportJson(), 'application/json');
    setMsg('Export downloaded. Keep it somewhere safe: it contains your transcripts and recordings.');
  };
  const importFile = async (f: File | undefined) => {
    if (!f || !storage) return;
    try { const r = await storage.importAll(await f.text()); setMsg(`Imported ${r.imported} items.`); changed(); }
    catch (e) { setMsg(e instanceof Error ? e.message : 'That file could not be imported.'); }
    if (file.current) file.current.value = '';
  };
  const clearAll = async () => {
    if (!storage || !window.confirm('Delete ALL SmartSales sessions, recordings and progress saved on this device? This cannot be undone.')) return;
    await storage.clearAll(); setMsg('Everything saved on this device was deleted.'); changed();
  };

  if (!storage) return <p role="alert" className="p-4 text-sm text-yellow-100">{storageError}</p>;
  return (
    <section aria-label="Session reports" className="flex min-w-0 flex-col gap-4 text-white" data-smartsales-reports>
      <h3 className="text-lg font-bold">Session reports</h3>
      {quota?.warning ? <p role="alert" className="rounded-xl border border-yellow-400/40 bg-yellow-400/10 px-3 py-2 text-sm text-yellow-100">{quota.warning}</p> : null}
      {error ? <p role="alert" className="text-sm text-red-300">{error}</p> : null}
      {msg ? <p role="status" className="text-xs text-emerald-300">{msg}</p> : null}
      {loading ? <p className="text-sm text-white/50">Loading…</p> : records.length === 0 ? (
        <p className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 text-sm text-white/60">No saved sessions yet. Finish a Free Practice call and its report will appear here.</p>
      ) : (
        <>
          <div>
            <label htmlFor="rep-session" className="mb-1 block text-xs font-semibold text-white/70">Session</label>
            <select id="rep-session" value={id || ''} onChange={(e) => setId(e.target.value)} className="w-full rounded-xl border border-white/15 bg-[#12131a] px-3 py-2 text-sm focus:border-primary focus:outline-none">
              {records.map((r) => <option key={r.id} value={r.id}>{label(r)}</option>)}
            </select>
          </div>
          {record ? (
            <div className="flex flex-wrap gap-2">
              <button type="button" className={btn} disabled={!turns.length} onClick={() => download(`transcript-${stamp}.txt`, transcriptToText(turns, { title: 'SmartSales AI practice transcript', startedAt: record.startedAt, customer: record.customerName }), 'text/plain')}>Download transcript (.txt)</button>
              <button type="button" className={btn} disabled={!report} onClick={() => report && download(`smartsales-report-${stamp}.pdf`, sessionPdf(record, report, turns) as unknown as BlobPart, 'application/pdf')}>Download PDF report</button>
              <button type="button" className={btn} onClick={() => download(`smartsales-session-${stamp}.csv`, sessionsToCsv([record]), 'text/csv')}>Download CSV</button>
              <button type="button" className={`${btn} hover:!border-red-400 hover:!text-red-300`} onClick={del}>Delete session</button>
            </div>
          ) : null}
          {audioUrl ? (
            <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-3">
              <p className="mb-2 text-xs font-semibold text-white/70">Your recording</p>
              {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
              <audio controls src={audioUrl} className="w-full" aria-label="Recording of this practice call" data-recording />
            </div>
          ) : record?.hasRecording ? <p className="text-xs text-white/50">The recording could not be loaded.</p> : null}
          {report ? (
            <div className="flex min-w-0 flex-col gap-3">
              <p className="text-sm text-white/70">Skills score <strong className="text-white">{report.overall}/100</strong>. Call length {formatTime(report.durationMs)}.</p>
              <ul className="flex flex-col gap-3">
                {METRIC_IDS.map((mid) => {
                  const m = report.metrics[mid];
                  return (
                    <li key={mid} className="min-w-0">
                      <ScoreBar label={m.label} value={m.score} note={m.basis} />
                      <p className="mt-1 break-words text-xs text-white/65">{m.feedback}</p>
                      {m.evidence.length ? <details className="mt-1 text-xs text-white/55"><summary className="cursor-pointer">Evidence ({m.evidence.length})</summary><ul className="mt-1 list-disc pl-5">{m.evidence.slice(0, 6).map((e, i) => <li key={i} className="break-words">&ldquo;{e.quote}&rdquo; at {formatTime(e.atMs)}</li>)}</ul></details> : null}
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : null}
          {turns.length ? (
            <details className="rounded-2xl border border-white/10 bg-white/[0.03] p-3 text-sm">
              <summary className="cursor-pointer font-semibold text-white/80">Transcript</summary>
              <ol className="mt-2 flex flex-col gap-1">{turns.map((t, i) => <li key={i} className="break-words text-white/75"><span className="text-white/40">[{formatTime(t.startMs)}]</span> <strong>{t.speaker === 'rep' ? 'You' : 'Customer'}:</strong> {t.text}</li>)}</ol>
            </details>
          ) : null}
        </>
      )}
      <div className="flex flex-col gap-2 border-t border-white/10 pt-4">
        <h4 className="text-sm font-bold text-primary">Your data on this device</h4>
        <p className="text-xs text-white/50">Everything is saved in this browser under your account only{quota?.usage != null && quota.quota ? `. Using ${(quota.usage / 1048576).toFixed(1)} MB of about ${Math.round(quota.quota / 1048576)} MB available` : ''}.</p>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={btn} onClick={exportAll}>Export everything (.json)</button>
          <label className={`${btn} cursor-pointer`}>Import export file<input ref={file} type="file" accept="application/json,.json" className="sr-only" onChange={(e) => void importFile(e.target.files?.[0])} /></label>
          <button type="button" className={`${btn} hover:!border-red-400 hover:!text-red-300`} onClick={clearAll}>Delete everything</button>
        </div>
      </div>
    </section>
  );
}

export default SmartSalesReports;
