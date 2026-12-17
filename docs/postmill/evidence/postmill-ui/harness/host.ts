// Local TEST host page for the Postmill Bulk Create bridge (dev only). Uses the repo's REAL bridge runner/verifier,
// REAL createBulkRenderQueue + buildFactoryProjects + settingsForAspect; only the browser renderer is a fake exporter.
import { createBulkRenderQueue } from '/home/user/remix-new-editor/src/features/personalization/shared/personalization/bulkRenderQueue';
import { buildFactoryProjects } from '/home/user/remix-new-editor/src/features/personalization/shared/personalization/bulkVideoFactory';
import { settingsForAspect } from '/home/user/remix-new-editor/src/features/personalization/shared/personalization/exportAllAspects';
import { createRenderBridgeHost } from '/home/user/remix-new-editor/services/postmill/bridge/src/runner';
import { createHostVerifier } from '/home/user/remix-new-editor/services/postmill/bridge/src/verifier';

const POSTMILL_ORIGIN = 'http://localhost:4200';
const w = window as any;
w.__log = [] as any[];
w.__ctl = { failNames: new Set<string>(), failOnceNames: new Set<string>(), delayMs: 400, renders: [] as any[], live: 0, peak: 0 };
const log = (kind: string, data: any) => { const e = { t: Date.now(), kind, ...data }; w.__log.push(e); const li = document.createElement('li'); li.textContent = `${kind} ${JSON.stringify(data)}`; document.getElementById('log')!.appendChild(li); };

const master: any = {
  videoUrl: 'https://cdn.example.test/master.mp4', isImageSource: false, audioUrl: null,
  brand: { businessName: 'Master Co', headline: 'Master headline', offer: '', cta: '', phone: '', website: '', contactExtra: '' },
  settings: { layout: 'standard', layers: [], brandColors: { primary: '#111111', accent: '#222222', text: '#ffffff' }, aspectRatio: '16:9', width: 1920, height: 1080, fps: 30, durationInFrames: 150, showEndCard: false },
};

// Spy listener: records EVERY cross-origin message the page receives (independent of the bridge) so the evidence shows real postMessage traffic.
window.addEventListener('message', (e) => {
  const d: any = e.data;
  if (d && typeof d === 'object' && 'type' in d && 'v' in d) {
    log('recv', { origin: e.origin, type: d.type, appId: d.appId, batchId: d.batchId, hasToken: !!d.token,
      rows: d.type === 'start-batch' ? d.payload?.rows?.length : undefined, aspects: d.payload?.aspectRatios, fieldMap: d.payload?.fieldMap,
      masterId: d.payload?.masterId, mode: d.payload?.mode });
    (w.__recv ||= []).push({ origin: e.origin, type: d.type, payload: d.payload, hasToken: !!d.token });
  }
});

async function main() {
  const cfg = await (await fetch('/config')).json();
  const host = createRenderBridgeHost<any>({
    verifier: createHostVerifier({ apps: { smartvid: { origins: [POSTMILL_ORIGIN], key: { alg: 'EdDSA', publicKey: cfg.publicKeyPem } } } }),
    issueToken: async (req) => { const r = await fetch('/token', { method: 'POST', body: JSON.stringify(req) }); const j = await r.json(); log('token-issued', { origin: req.origin, batchId: req.batchId, expiresAt: j.expiresAt }); return j; },
    masters: [{ id: 'default', label: 'Current project (test master)' }],
    resolveMaster: async () => master,
    buildProjects: (id, m, rows, map) => buildFactoryProjects(id, m, rows, map as never),
    reshapeAspect: (p, aspect) => ({ ...p, settings: settingsForAspect(p.settings, aspect) }),
    createQueue: (o) => createBulkRenderQueue(o as never),
    exportVideo: async ({ inputProps, signal, onProgress }) => {
      const c = w.__ctl; c.live++; c.peak = Math.max(c.peak, c.live);
      const name = inputProps.brand.businessName; const aspect = inputProps.settings.aspectRatio;
      c.renders.push({ name, aspect, at: Date.now() });
      try {
        const steps = 4;
        for (let i = 1; i <= steps; i++) {
          await new Promise((r) => setTimeout(r, c.delayMs / steps));
          if (signal.aborted) return { ok: false as const, reason: 'cancelled' as const, error: 'cancelled' };
          onProgress(i / steps);
        }
        if (c.failNames.has(name) || c.failOnceNames.has(name)) { c.failOnceNames.delete(name); return { ok: false as const, reason: 'render-failed' as const, error: 'fake encoder crashed' }; }
        return { ok: true as const, blob: new Blob(['fake-mp4'], { type: 'video/mp4' }), mimeType: 'video/mp4', extension: 'mp4', warning: null };
      } finally { c.live--; }
    },
    upload: async (_blob, meta) => ({ url: `https://cdn.example.test/${meta.batchId}-row${meta.rowIndex + 1}-${meta.aspect.replace(':', 'x')}.mp4` }),
    createObjectUrl: (b) => URL.createObjectURL(b),
    revokeObjectUrl: (u) => URL.revokeObjectURL(u),
    postTo: (source, message, origin) => { log('send', { origin, type: message.type, payloadKeys: Object.keys((message as any).payload || {}), state: (message as any).payload?.state, status: (message as any).payload?.status, row: (message as any).payload?.rowIndex }); (source as Window).postMessage(message, origin); },
    onEvent: (ev) => { log('bridge-event', ev); (w.__events ||= []).push(ev); },
  });
  host.attach(window);
  log('ready', { allowedPostmillOrigin: POSTMILL_ORIGIN, myOrigin: location.origin });
  document.getElementById('open')!.addEventListener('click', () => { w.__pm = window.open(POSTMILL_ORIGIN + '/media/designer', 'postmill'); });
  w.__open = (url: string) => (w.__pm = window.open(url, 'postmill'));
}
main();
