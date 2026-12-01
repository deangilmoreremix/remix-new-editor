// [remix] Personalization in the new editor: who the video is previewed as, each contact's images (with free on-device background
// removal), Prepare all, "Ready to export?", the layout check, and the shortcuts into the Personalize window. The same shared core
// as the classic editor's panels (src/lib/personalization/*) through lib/personalization/service.ts.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { usePersonalization } from '@cinegen/hooks/use-personalization';
import * as svc from '@cinegen/lib/personalization/service';

interface Props { project: svc.ProjectLike; onClose: () => void; onOpenWindow: (openTo?: string) => void; /** Move the Personalize window's overlays to the recommended placement; resolves with a message */ onRecommend?: (profile: Record<string, unknown> | null) => Promise<string> }

const card = { border: '1px solid var(--border-subtle)', borderRadius: 12, padding: 14, background: 'var(--bg-elevated)' } as const;
const btn = { background: 'var(--bg-input, transparent)', color: 'inherit', border: '1px solid var(--border-medium, rgba(255,255,255,.18))', borderRadius: 8, fontSize: 12, padding: '6px 10px', cursor: 'pointer' } as const;
const h = { fontSize: 12, fontWeight: 700, letterSpacing: '.06em', textTransform: 'uppercase', margin: '0 0 8px' } as const;
const SEVERITY: Record<string, string> = { error: '⛔', warning: '⚠️', info: 'ℹ️' };

export function PersonalizationPanel({ project, onClose, onOpenWindow, onRecommend }: Props) {
  const { contacts, activeId, selectContact, profile } = usePersonalization();
  const [, setRev] = useState(0);
  const refresh = useCallback(() => setRev((n) => n + 1), []);
  const [prep, setPrep] = useState<{ pct: number; message: string } | null>(null);
  const [workingOn, setWorkingOn] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [measuring, setMeasuring] = useState(false);
  const [recommendNote, setRecommendNote] = useState('');
  useEffect(() => { window.addEventListener('remix:contact-changed', refresh); return () => window.removeEventListener('remix:contact-changed', refresh); }, [refresh]);
  useEffect(() => { const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); }; window.addEventListener('keydown', onKey); return () => window.removeEventListener('keydown', onKey); }, [onClose]);

  const images = useMemo(() => svc.imagesOf(profile), [profile]);
  const prepInfo = svc.prepareInfo(project);
  const ready = svc.readiness(project);
  const layout = svc.layoutReport(project);

  const cutout = async (assetId: string) => { if (!activeId) return; setWorkingOn(assetId); await svc.removeImageBackground(activeId, assetId); setWorkingOn(null); refresh(); };
  const runPrepare = async () => {
    if (!window.confirm(`Remove the background from ${prepInfo.items.length} image${prepInfo.items.length === 1 ? '' : 's'}? It runs on this device and is free. The first time it downloads a ~192 MB model.`)) return;
    setPrep({ pct: 0, message: 'Starting…' });
    await svc.prepareAll(project, (pct, message) => setPrep({ pct, message }));
    setPrep(null); refresh();
  };
  const fix = (item: { contactId?: string | null; fix?: { type: string } | null }) => {
    if (item.contactId) selectContact(item.contactId);
    if (item.fix?.type === 'open-personalize') onOpenWindow();
    else if (item.fix?.type === 'prepare-all') void runPrepare();
  };

  return (
    <div role="dialog" aria-label="Personalization" style={{ position: 'fixed', inset: 0, zIndex: 1000, background: 'rgba(0,0,0,.55)', display: 'grid', placeItems: 'center' }} onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div style={{ width: 'min(760px, 94vw)', maxHeight: '88vh', overflow: 'auto', background: 'var(--bg-surface, #111)', color: 'inherit', borderRadius: 16, border: '1px solid var(--border-medium)', padding: 20, display: 'grid', gap: 14 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <strong style={{ fontSize: 16 }}>Personalization</strong>
          <span style={{ flex: 1 }} />
          <button type="button" style={btn} onClick={() => onOpenWindow()}>Open Personalize window</button>
          <button type="button" style={btn} onClick={() => onOpenWindow('templates')}>Browse templates</button>
          <button type="button" aria-label="Close personalization" style={btn} onClick={onClose}>✕</button>
        </div>

        <section style={card}>
          <h3 style={h}>Preview as</h3>
          {contacts.length ? (
            <select aria-label="Preview as contact" value={activeId ?? ''} onChange={(e) => selectContact(e.target.value || null)} style={{ ...btn, width: '100%' }}>
              <option value="">No contact (show the {'{{tokens}}'})</option>
              {contacts.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          ) : <div style={{ fontSize: 12, opacity: 0.7 }}>No contacts yet. Open the Personalize window and add a business: it shows up here.</div>}
        </section>

        <section style={card}>
          <h3 style={h}>Images{profile ? ` · ${svc.nameOf(profile as never)}` : ''}</h3>
          {!profile ? <div style={{ fontSize: 12, opacity: 0.7 }}>Pick a contact to see their images.</div>
            : !images.length ? <div style={{ fontSize: 12, opacity: 0.7 }}>This contact has no images yet. Add them in the Personalize window.</div>
            : <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 10 }}>
              {images.map((m) => (
                <div key={m.id} data-image-id={m.id} style={{ border: '1px solid var(--border-subtle)', borderRadius: 10, padding: 8, display: 'grid', gap: 6 }}>
                  <div style={{ height: 90, borderRadius: 6, background: 'repeating-conic-gradient(#2a2a2a 0% 25%, #1c1c1c 0% 50%) 50% / 16px 16px', display: 'grid', placeItems: 'center', overflow: 'hidden' }}>
                    <img src={m.src} alt={m.name} style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }} />
                  </div>
                  <div style={{ fontSize: 11, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{m.roleLabel}{m.transparent ? ' · transparent' : ''}</div>
                  {m.saved && (
                    <div style={{ display: 'flex', gap: 6 }}>
                      {!m.transparent && <button type="button" data-cutout style={btn} disabled={workingOn === m.id || !!prep} onClick={() => void cutout(m.id)}>{workingOn === m.id ? 'Working…' : 'Remove background'}</button>}
                      {m.transparent && m.hasOriginal && <button type="button" style={btn} onClick={() => { svc.useOriginalImage(activeId!, m.id); refresh(); }}>Use original</button>}
                    </div>
                  )}
                </div>
              ))}
            </div>}
        </section>

        <section style={card}>
          <h3 style={h}>Prepare all contacts' images</h3>
          {!prepInfo.hasKeys ? <div style={{ fontSize: 12, opacity: 0.7 }}>Add a Personalized Image to the timeline first: this removes the background from the images it uses, for every contact.</div>
            : prep ? <div style={{ display: 'flex', gap: 10, alignItems: 'center', fontSize: 12 }}><progress value={prep.pct} max={100} /> {prep.message} <button type="button" style={btn} onClick={svc.cancelPrepare}>Cancel</button></div>
            : prepInfo.items.length ? <button type="button" data-prepare style={btn} onClick={() => void runPrepare()}>Prepare {prepInfo.items.length} image{prepInfo.items.length === 1 ? '' : 's'}</button>
            : <div style={{ fontSize: 12, opacity: 0.7 }}>Every contact image this video uses is already prepared.</div>}
        </section>

        <section style={card}>
          <h3 style={h}>Ready to export?</h3>
          <div data-readiness style={{ fontSize: 12, marginBottom: 8 }}>{ready.status === 'ready' ? '✅ Ready to export.' : ready.status === 'blocked' ? '⛔ Fix these before exporting.' : '⚠️ A few things to look at.'}</div>
          <div style={{ display: 'grid', gap: 6 }}>
            {ready.items.map((item: { id: string; severity: string; message: string; contactId?: string | null; fix?: { type: string; label: string } | null }) => (
              <div key={item.id} style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 12 }}>
                <span>{SEVERITY[item.severity] ?? '•'}</span><span style={{ flex: 1 }}>{item.message}</span>
                {item.fix && <button type="button" style={btn} onClick={() => fix(item)}>{item.fix.label}</button>}
              </div>
            ))}
          </div>
          <div style={{ marginTop: 8 }}>
            <button type="button" style={btn} disabled={checking} onClick={async () => { setChecking(true); try { await svc.checkImagesLoad(project); } finally { setChecking(false); refresh(); } }}>{checking ? 'Checking…' : 'Check that images load'}</button>
          </div>
        </section>

        <section style={card}>
          <h3 style={h}>Layout check</h3>
          {!layout.hasLayers ? <div style={{ fontSize: 12, opacity: 0.7 }}>{layout.message}</div> : (
            <>
              <div data-layout style={{ fontSize: 12, marginBottom: 6 }}>{layout.report.status === 'ready' ? '✅ Nothing to fix.' : layout.report.status === 'review-required' ? '⚠️ Worth a look.' : '⚠️ Needs adjustment.'}</div>
              {layout.report.issues.map((i: { code: string; layerId?: string; message: string }, n: number) => <div key={`${i.code}${i.layerId ?? n}`} style={{ fontSize: 12 }}>• {i.message}</div>)}
              {layout.report.notes?.map((t: string) => <div key={t} style={{ fontSize: 11, opacity: 0.6 }}>{t}</div>)}
              <div style={{ marginTop: 8, display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                {onRecommend && <button type="button" data-recommend style={btn} onClick={async () => { setRecommendNote(await onRecommend(profile)); refresh(); }}>Apply recommended placement</button>}
                {recommendNote && <span style={{ fontSize: 11, opacity: 0.7 }}>{recommendNote}</span>}
                <button type="button" data-measure style={btn} disabled={measuring} onClick={async () => { setMeasuring(true); try { await svc.measureReadability(project); } finally { setMeasuring(false); refresh(); } }}>{measuring ? 'Measuring…' : layout.measured ? 'Measure again' : 'Measure readability'}</button>
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
