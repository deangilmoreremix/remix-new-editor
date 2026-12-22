// [remix] OpenChatCut motion-graphics templates (assets/templates/*.json), hosted on the editor's existing sandboxed code renderer
// (src/lib/editor/remotion/codeLayer.jsx: opaque-origin iframe + static code gate). Upstream's template-host evaluates `({ item }) => JSX`
// in-page; here the template is wrapped as the sandbox's `function Animation({ props })` and still has to pass `checkAnimationCode`,
// so templates the gate rejects are listed as unavailable instead of being run.
// @ts-expect-error plain JS gate shared with the export runner
import { checkAnimationCode } from '../../../lib/editor/agent/codeGate.js';
import { t as t_ } from '../../../openchatcut/i18n/t';
import { mgEn } from './mg-templates-en';
import type { OverlayClip } from '@cinegen/types/workspace';

export interface MgPropField { key: string; type: string; defaultValue?: unknown; label?: string; min?: number; max?: number; step?: number; options?: Array<string | { value: string; label?: string }> }
export interface MgTemplate { id: string; name: string; category: string; description?: string; width: number; height: number; fps: number; durationInFrames: number; props: Record<string, unknown>; propSchema: MgPropField[]; code: string; thumb?: string; usable: boolean; why?: string }

const PACKS = ['social-shorts-templates', 'koubo-scenes-templates', 'openchatcut-templates'];
let cache: Promise<MgTemplate[]> | null = null;
/** Templates the code gate rejected only because of spelling (a variable named `top`, string `+` chains) load from the repaired pack made by scripts/repair-mg-templates.mjs; the gate still checks the repaired code. */
const REPAIRED = 'repaired';

/** Wrap an upstream template so it runs as the sandbox's `Animation({ props })`. */
export function mgCode(code: string): string {
  // The component is the declaration that takes `{ item ... }`. Some templates declare helpers first (e.g. `withAlphaRG`), so "the first
  // declaration" would wrap a helper and render a blank frame; it is only the fallback when no declaration takes `item`.
  const comp = code.match(/(?:^|\n)\s*(?:(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?\(?\s*\{\s*item\b|function\s+([A-Za-z_$][\w$]*)\s*\(\s*\{\s*item\b)/);
  const m = code.match(/(?:^|\n)\s*(?:const|let|var|function)\s+([A-Za-z_$][\w$]*)/);
  const name = comp?.[1] ?? comp?.[2] ?? m?.[1] ?? 'Template';
  code = code.replace(/第 \{chapter\} 点/g, 'Point {chapter}'); // the one on-screen string that lives in code rather than in props
  return `${code}\nfunction Animation({ props }) { const { width, height } = useVideoConfig(); return <${name} item={{ props, width, height }} />; }`;
}

export function gateTemplate(code: string): { ok: boolean; why?: string } {
  const r = checkAnimationCode(mgCode(code)) as { ok: boolean; errors: string[] };
  return r.ok ? { ok: true } : { ok: false, why: r.errors[0] };
}

export function loadMgTemplates(base = '/occ-templates'): Promise<MgTemplate[]> {
  let failed = 0; // template packs that could not be downloaded
  cache ??= Promise.all([Promise.all(PACKS.map(async (p) => {
    try { const r = await fetch(`${base}/${p}.json`); if (r.ok) return (await r.json()) as Array<Record<string, unknown>>; failed++; return []; } catch { failed++; return []; }
  })), (async () => { try { const r = await fetch(`${base}/${REPAIRED}.json`); return r.ok ? ((await r.json()) as Record<string, string>) : {}; } catch { return {}; } })()]).then(([packs, fixed]) => {
    // every pack failed: an error (the window offers Retry); only some failed: a partial list that is NOT remembered, so the next open asks again
    if (failed === PACKS.length) throw new Error('the motion graphics could not be downloaded');
    if (failed > 0) cache = null;
    return packs.flat().map((tpl) => {
    const t = tpl;
    const code = fixed[String(t.id)] ?? String(t.code ?? '');
    const g = gateTemplate(code);
    // OpenChatCut keys its UI strings by the Chinese original and ships an English dictionary: names, labels and sample text use it where it has an entry
    const en = (v: unknown) => (typeof v === 'string' ? mgEn(t_(v)) : v);
    const schema = ((t.propSchema as MgPropField[]) ?? []).map((f) => ({ ...f, label: en(f.label) as string, defaultValue: en(f.defaultValue), options: f.options?.map((o) => (typeof o === 'string' ? mgEn(t_(o)) : { ...o, label: en(o.label) as string })) }));
    const props = Object.fromEntries(Object.entries((t.props as Record<string, unknown>) ?? {}).map(([k, v]) => [k, en(v)]));
    // `code` MUST be the code that was gated (the repaired copy when there is one): the sandbox gates again at render time, so handing
    // it the original (which `{ ...t }` carries) made every repaired template pass here and then be rejected when added to the timeline.
    return { ...(t as object), code, name: en(t.name) as string, description: en(t.description) as string, category: en(t.category) as string, width: Number(t.width) || 1920, height: Number(t.height) || 1080, fps: Number(t.fps) || 30, durationInFrames: Number(t.durationInFrames) || 90,
      props, propSchema: schema, usable: g.ok, why: g.why } as MgTemplate;
    });
  }).catch((e) => { cache = null; throw e; }); // a failed load is not remembered, so Retry can try again
  return cache;
}

/**
 * A few templates (two Finance Explainer polls) ship an image prop whose default is a bare id ("52fdeacd8c") for which no file exists, so the
 * export stopped with "Error loading image". Such a value is replaced by a generated dark gradient picture; the user can still pick a real one.
 * Values that look like a path, a URL or a data URL are never touched.
 */
export function isDanglingImageId(v: unknown): boolean {
  return typeof v === 'string' && /^[A-Za-z0-9]{6,24}$/.test(v) && !/^\d+$/.test(v);
}
let placeholderPicture: string | null = null;
/** A deterministic 64x36 dark gradient PNG (data URL); a 1x1 dark PNG where no canvas exists. */
export function placeholderImageUrl(): string {
  if (placeholderPicture) return placeholderPicture;
  const fallback = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
  try {
    if (typeof document === 'undefined') return (placeholderPicture = fallback);
    const c = document.createElement('canvas'); c.width = 64; c.height = 36;
    const g = c.getContext('2d');
    if (!g) return (placeholderPicture = fallback);
    const grad = g.createLinearGradient(0, 0, 64, 36); grad.addColorStop(0, '#1f2937'); grad.addColorStop(1, '#0f172a');
    g.fillStyle = grad; g.fillRect(0, 0, 64, 36);
    return (placeholderPicture = c.toDataURL('image/png'));
  } catch { return (placeholderPicture = fallback); }
}
/** The props with every dangling image id (an `image` prop that is a bare id) swapped for the placeholder picture. */
export function withPlaceholderImages(props: Record<string, unknown>, schema: MgPropField[] | undefined): Record<string, unknown> {
  const out = { ...props };
  for (const f of schema ?? []) if (f.type === 'image' && isDanglingImageId(out[f.key])) out[f.key] = placeholderImageUrl();
  return out;
}

export function createMgOverlay(t: MgTemplate, startSec: number): OverlayClip {
  const id = `mg-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const start = Math.max(0, startSec);
  return { id, type: 'mg-template', name: t.name, start, end: start + t.durationInFrames / t.fps, templateId: t.id, code: t.code, props: { ...t.props }, propSchema: t.propSchema, tplWidth: t.width, tplHeight: t.height, tplFps: t.fps };
}

/** Composition layer for an overlay (export + the sandbox preview frame). */
export function mgOverlayLayer(o: OverlayClip, fps: number) {
  const from = Math.round(o.start * fps);
  return { id: o.id, kind: 'code', trackIndex: 99, from, durationInFrames: Math.max(1, Math.round((o.end - o.start) * fps)), effects: [], code: mgCode(String(o.code ?? '')), props: withPlaceholderImages((o.props as Record<string, unknown>) ?? {}, o.propSchema as MgPropField[] | undefined), title: o.name };
}
