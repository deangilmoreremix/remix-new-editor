/**
 * Non-destructive effect stacks. Every image layer keeps its original asset plus an ordered list of
 * { slug, values }; this module turns that into pixels (previews on a downscaled proxy, off the main
 * thread via the engine worker; full resolution for export).
 */
import { FREE_ENGINE_TOOLS, defaultValues } from '../../lib/freeImageEdit/tools.js';
import { runPixelsAsync, runFreeEdit } from '../../lib/freeImageEdit/index.js';
import { bitmapToPixels, pixelsToCanvas, canvasToBlob } from '../../lib/freeImageEdit/canvasOps.js';

/** The engine's on-device AI tool with some controls/options removed (what a layer effect cannot carry). */
const engineAi = (slug, tweak) => {
  const t = FREE_ENGINE_TOOLS.find((x) => x.slug === slug);
  return t ? tweak({ ...t, group: 'AI (on-device)', controls: t.controls.map((c) => ({ ...c })) }) : null;
};
export const AI_TOOLS = [
  {
    slug: 'remove-background', name: 'Remove background (AI)', group: 'AI (on-device)', kind: 'ai', controls: [],
    description: 'Cut the subject out of its background. Runs on your device; the model downloads once.',
  },
  engineAi('portrait-retouch', (t) => t),
  // "Your image" needs a second picture, which a layer effect cannot hold: put that picture on a layer under this one instead.
  engineAi('background-studio', (t) => ({
    ...t, secondary: undefined,
    description: 'Replace the background: transparent, colour, gradient or blur. For your own picture, put it on a layer under this one.',
    controls: t.controls.map((c) => (c.key === 'mode' ? { ...c, options: c.options.filter((o) => o !== 'Your image') } : c)),
  })),
  // The effect keeps the photo's size, so the "cropped to the object" output is left out.
  engineAi('select-object', (t) => ({
    ...t,
    controls: t.controls.map((c) => (c.key === 'output' ? { ...c, options: c.options.filter((o) => !/cropped/i.test(o)) } : c)),
  })),
].filter(Boolean);

/** Everything that can sit in a layer's effect stack. */
export const EFFECT_TOOLS = [...FREE_ENGINE_TOOLS.filter((t) => t.kind === 'pixels'), ...AI_TOOLS];
export const getEffectTool = (slug) => EFFECT_TOOLS.find((t) => t.slug === slug) || null;

export function effectDefaults(slug) {
  const t = getEffectTool(slug);
  if (!t) return {};
  return defaultValues(t);
}

const mergedValues = (e) => ({ ...effectDefaults(e.slug), ...(e.values || {}) });
const enabledEffects = (layer) => (layer.effects || []).filter((e) => e.enabled !== false && getEffectTool(e.slug));

/** Cache key of a layer's rendered pixels; equal keys mean equal pixels. */
export function effectsKey(layer) {
  const fx = enabledEffects(layer);
  if (!layer.assetId || !fx.length) return '';
  return `${layer.assetId}|${fx.map((e) => `${e.slug}:${JSON.stringify(mergedValues(e))}`).join('>')}`;
}

class Superseded extends Error {}

/**
 * Settings given in pixels (controls marked `px`) are meant for the full-size photo. The preview runs on a
 * smaller proxy, so scale them by the proxy ratio there; the picture then comes out `ratio` times the size of
 * the full-size result and dividing by the ratio recovers the real size. Everything else is left as is.
 */
export function scaleForProxy(slug, values, ratio) {
  const t = getEffectTool(slug);
  if (!t || !(ratio > 0) || ratio === 1) return values;
  const out = { ...values };
  (t.controls || []).forEach((c) => {
    if (c.px && out[c.key] !== undefined && out[c.key] !== '' && Number.isFinite(Number(out[c.key]))) out[c.key] = Number(out[c.key]) * ratio;
  });
  return out;
}

async function runOne(slug, pixels, values, { onProgress, signal } = {}) {
  const t = getEffectTool(slug);
  if (t.kind === 'pixels') return runPixelsAsync(slug, pixels, values, signal);
  // on-device AI: round-trip through a PNG blob
  const c = pixelsToCanvas(pixels);
  const blob = await canvasToBlob(c, 'image/png');
  const url = URL.createObjectURL(blob);
  try {
    const out = await runFreeEdit(slug, { sourceUrl: url, values, onProgress, signal });
    const bmp = await createImageBitmap(out.blob);
    const px = bitmapToPixels(bmp);
    bmp.close?.();
    URL.revokeObjectURL(out.url);
    return px;
  } finally { URL.revokeObjectURL(url); }
}

export function createEffectsRunner({ assets, onUpdate, onBusy, onError, onProgress, delay = 180 }) {
  const entries = new Map(); // layerId -> { key, canvas, scale, pendingKey, seq, timer, steps:[{key,pixels}] }
  const srcPixels = new Map(); // assetId -> proxy pixels
  let busyCount = 0;
  const setBusy = (d) => { busyCount += d; onBusy?.(busyCount > 0); };

  const getEntry = (id) => { if (!entries.has(id)) entries.set(id, { key: '', canvas: null, scale: 1, pendingKey: '', seq: 0, timer: null, steps: [] }); return entries.get(id); };

  function proxyPixels(assetId) {
    if (!srcPixels.has(assetId)) srcPixels.set(assetId, bitmapToPixels(assets.proxy(assetId)));
    return srcPixels.get(assetId);
  }

  async function run(layer, e, seq, key) {
    const fx = enabledEffects(layer);
    const a = assets.get(layer.assetId);
    if (!a) return;
    setBusy(1);
    try {
      let pixels = proxyPixels(layer.assetId);
      const proxyRatio = assets.proxy(layer.assetId).width / a.width;
      const keys = [];
      let acc = layer.assetId;
      for (let i = 0; i < fx.length; i += 1) {
        acc = `${acc}>${fx[i].slug}:${JSON.stringify(mergedValues(fx[i]))}`;
        keys.push(acc);
        const hit = e.steps[i] && e.steps[i].key === acc ? e.steps[i] : null;
        if (hit) { pixels = hit.pixels; continue; }
        if (seq !== e.seq) throw new Superseded();
        pixels = await runOne(fx[i].slug, pixels, scaleForProxy(fx[i].slug, mergedValues(fx[i]), proxyRatio), { onProgress: (p) => onProgress?.(layer.id, p) });
        if (seq !== e.seq) throw new Superseded();
        e.steps[i] = { key: acc, pixels };
      }
      e.steps.length = fx.length;
      // keep memory bounded: only the last 3 intermediate results stay cached
      e.steps.forEach((s, i) => { if (s && i < fx.length - 3) e.steps[i] = null; });
      e.canvas = pixelsToCanvas(pixels);
      e.proxyRatio = assets.proxy(layer.assetId).width / a.width;
      e.key = key; e.pendingKey = ''; e.error = '';
      onUpdate?.(layer.id);
    } catch (err) {
      if (err instanceof Superseded || err?.code === 'cancelled') return;
      e.pendingKey = ''; e.error = err?.message || 'Effect failed';
      e.key = key; e.canvas = null;
      onError?.(layer.id, e.error);
    } finally { setBusy(-1); }
  }

  return {
    /** Make sure the layer's stack is (being) rendered. */
    request(layer, { immediate = false } = {}) {
      if (layer.type !== 'image') return;
      const key = effectsKey(layer);
      const e = getEntry(layer.id);
      if (!key) { e.seq += 1; clearTimeout(e.timer); e.key = ''; e.pendingKey = ''; e.canvas = null; e.error = ''; return; }
      if (e.key === key || e.pendingKey === key) return;
      e.pendingKey = key; e.seq += 1;
      const seq = e.seq; clearTimeout(e.timer);
      const snapshot = { id: layer.id, assetId: layer.assetId, effects: layer.effects };
      if (immediate) run(snapshot, e, seq, key);
      else e.timer = setTimeout(() => run(snapshot, e, seq, key), delay);
    },
    /** Current rendered canvas for the stack, or null (meaning: show the original). */
    get(layer) {
      const e = entries.get(layer.id);
      if (!e || !e.canvas) return null;
      return e.canvas;
    },
    /** proxy-resolution / full-resolution ratio of the last result (for size reconciliation) */
    ratio(layer) { return entries.get(layer.id)?.proxyRatio || 1; },
    /** Rendered canvas only if it matches the layer's CURRENT stack (never stale). */
    getStrict(layer) { const e = entries.get(layer.id); return e && e.canvas && e.key === effectsKey(layer) ? e.canvas : null; },
    isPending(layer) { const e = entries.get(layer.id); return !!(e && e.pendingKey); },
    error(layer) { return entries.get(layer.id)?.error || ''; },
    /** Full-resolution render for export / merge (not cached). Resolves to a drawable. */
    async renderFull(layer, { onProgress: prog } = {}) {
      const a = assets.get(layer.assetId);
      if (!a) return null;
      const fx = enabledEffects(layer);
      if (!fx.length) return a.source;
      let pixels = bitmapToPixels(a.source);
      for (let i = 0; i < fx.length; i += 1) {
        pixels = await runOne(fx[i].slug, pixels, mergedValues(fx[i]), { onProgress: prog });
      }
      return pixelsToCanvas(pixels);
    },
    drop(id) { const e = entries.get(id); if (e) { clearTimeout(e.timer); entries.delete(id); } },
    dropSources(keep) { for (const k of [...srcPixels.keys()]) if (!keep.has(k)) srcPixels.delete(k); },
    dispose() { entries.forEach((e) => clearTimeout(e.timer)); entries.clear(); srcPixels.clear(); },
  };
}
