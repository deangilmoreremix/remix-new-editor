/**
 * Stock-media results -> one safe, attributed shape. Pure functions over the JSON our own proxies return
 * (/api/openverse, /api/pexels, /api/pixabay). The Openverse part mirrors `openverseMedia.ts` in the host apps (a parity test
 * runs against the host copy when it is present). Anything whose file URL is not a public https URL is dropped, never passed on.
 */
import { z } from 'zod';
import { checkUrl } from './url-guard';
import { cleanExternalText } from './hygiene';

export const StockItemSchema = z.object({
  id: z.string(),
  source: z.enum(['openverse', 'pexels', 'pixabay']),
  kind: z.enum(['image', 'video', 'audio']),
  name: z.string(),
  thumb: z.string(),
  src: z.string(),
  width: z.number().optional(),
  height: z.number().optional(),
  /** Seconds. */
  duration: z.number().optional(),
  credit: z.string(),
  creditUrl: z.string().optional(),
  landingUrl: z.string().optional(),
  license: z.string(),
  licenseUrl: z.string().optional(),
  attribution: z.string(),
  /** False for non-commercial licences: such media must not go into marketing or outreach videos. */
  commercialOk: z.boolean(),
  /** False for no-derivatives licences: such media must not be edited, cropped or overlaid. */
  derivativesOk: z.boolean(),
  attributionRequired: z.boolean(),
  /** Provider rule worth showing next to the item. */
  note: z.string().optional(),
});
export type StockItem = z.infer<typeof StockItemSchema>;

type Raw = Record<string, unknown>;
const str = (v: unknown, max = 300) => cleanExternalText(typeof v === 'string' ? v : '', max);
const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
const arr = (v: unknown): Raw[] => (Array.isArray(v) ? v.filter((x): x is Raw => !!x && typeof x === 'object') : []);
const safeUrl = (v: unknown): string => { const s = typeof v === 'string' ? v.trim() : ''; return s && checkUrl(s).ok ? s : ''; };

export function licenseFlags(license: string): { commercialOk: boolean; derivativesOk: boolean; attributionRequired: boolean } {
  const parts = license.toLowerCase().split('-');
  const publicDomain = parts[0] === 'cc0' || parts[0] === 'pdm';
  return { commercialOk: !parts.includes('nc'), derivativesOk: !parts.includes('nd'), attributionRequired: !publicDomain };
}

export function normalizeOpenverse(kind: 'images' | 'audio', body: unknown): StockItem[] {
  const out: StockItem[] = [];
  for (const raw of arr((body as Raw | null)?.results)) {
    const id = str(raw.id, 80);
    const src = safeUrl(raw.url);
    if (!id || !src) continue;
    const license = str(raw.license, 40);
    const creator = str(raw.creator, 120);
    const title = str(raw.title, 200) || (kind === 'audio' ? 'Audio' : 'Image');
    const ms = num(raw.duration);
    out.push({
      id, source: 'openverse', kind: kind === 'audio' ? 'audio' : 'image', name: title,
      thumb: safeUrl(raw.thumbnail) || (kind === 'images' ? src : ''), src,
      ...(num(raw.width) !== undefined ? { width: num(raw.width) } : {}), ...(num(raw.height) !== undefined ? { height: num(raw.height) } : {}),
      // Openverse reports audio length in milliseconds.
      ...(kind === 'audio' && ms !== undefined ? { duration: Math.round(ms / 100) / 10 } : {}),
      credit: creator || str(raw.source, 80) || 'Unknown creator',
      ...(safeUrl(raw.creator_url) ? { creditUrl: safeUrl(raw.creator_url) } : {}),
      ...(safeUrl(raw.foreign_landing_url) ? { landingUrl: safeUrl(raw.foreign_landing_url) } : {}),
      license, ...(safeUrl(raw.license_url) ? { licenseUrl: safeUrl(raw.license_url) } : {}),
      attribution: str(raw.attribution, 400) || (creator ? `"${title}" by ${creator}` : `"${title}"`),
      ...licenseFlags(license),
    });
  }
  return out;
}

export function normalizePexels(kind: 'photos' | 'videos', body: unknown): StockItem[] {
  const out: StockItem[] = [];
  const base = { source: 'pexels' as const, license: 'Pexels License', licenseUrl: 'https://www.pexels.com/license/', commercialOk: true, derivativesOk: true, attributionRequired: false };
  if (kind === 'photos') {
    for (const p of arr((body as Raw | null)?.photos)) {
      const src0 = (p.src ?? {}) as Raw;
      const src = safeUrl(src0.large2x) || safeUrl(src0.large) || safeUrl(src0.original);
      const id = str(String(p.id ?? ''), 40);
      if (!id || !src) continue;
      const credit = str(p.photographer, 120) || 'Pexels contributor';
      out.push({ ...base, id, kind: 'image', name: str(p.alt, 200) || 'Pexels photo', thumb: safeUrl(src0.medium) || safeUrl(src0.small) || src, src,
        ...(num(p.width) !== undefined ? { width: num(p.width) } : {}), ...(num(p.height) !== undefined ? { height: num(p.height) } : {}),
        credit, ...(safeUrl(p.photographer_url) ? { creditUrl: safeUrl(p.photographer_url) } : {}), ...(safeUrl(p.url) ? { landingUrl: safeUrl(p.url) } : {}),
        attribution: `Photo by ${credit} on Pexels` });
    }
  } else {
    for (const v of arr((body as Raw | null)?.videos)) {
      const files = arr(v.video_files).filter((f) => safeUrl(f.link) && (f.file_type === undefined || f.file_type === 'video/mp4'));
      // Largest file up to 1080p wide: the renderer does not need more, and bigger files cost the customer time.
      const pick = files.filter((f) => (num(f.width) ?? 0) <= 1920).sort((a, b) => (num(b.width) ?? 0) - (num(a.width) ?? 0))[0] ?? files[0];
      const id = str(String(v.id ?? ''), 40);
      if (!id || !pick) continue;
      const user = (v.user ?? {}) as Raw;
      const credit = str(user.name, 120) || 'Pexels contributor';
      out.push({ ...base, id, kind: 'video', name: 'Pexels video', thumb: safeUrl(v.image), src: safeUrl(pick.link),
        ...(num(pick.width) !== undefined ? { width: num(pick.width) } : {}), ...(num(pick.height) !== undefined ? { height: num(pick.height) } : {}),
        ...(num(v.duration) !== undefined ? { duration: num(v.duration) } : {}),
        credit, ...(safeUrl(user.url) ? { creditUrl: safeUrl(user.url) } : {}), ...(safeUrl(v.url) ? { landingUrl: safeUrl(v.url) } : {}),
        attribution: `Video by ${credit} on Pexels` });
    }
  }
  return out;
}

export function normalizePixabay(kind: 'images' | 'videos', body: unknown): StockItem[] {
  const out: StockItem[] = [];
  const base = { source: 'pixabay' as const, license: 'Pixabay Content License', licenseUrl: 'https://pixabay.com/service/license-summary/', commercialOk: true, derivativesOk: true, attributionRequired: false,
    note: 'Pixabay forbids permanent hotlinking: copy the file into the project instead of linking to this URL.' };
  for (const h of arr((body as Raw | null)?.hits)) {
    const id = str(String(h.id ?? ''), 40);
    const credit = str(h.user, 120) || 'Pixabay contributor';
    const tags = str(h.tags, 120);
    if (kind === 'images') {
      const src = safeUrl(h.largeImageURL) || safeUrl(h.webformatURL);
      if (!id || !src) continue;
      out.push({ ...base, id, kind: 'image', name: tags || 'Pixabay image', thumb: safeUrl(h.previewURL) || safeUrl(h.webformatURL) || src, src,
        ...(num(h.imageWidth) !== undefined ? { width: num(h.imageWidth) } : {}), ...(num(h.imageHeight) !== undefined ? { height: num(h.imageHeight) } : {}),
        credit, ...(safeUrl(h.pageURL) ? { landingUrl: safeUrl(h.pageURL) } : {}), attribution: `Image by ${credit} from Pixabay` });
    } else {
      const sizes = (h.videos ?? {}) as Record<string, Raw>;
      const pick = [sizes.large, sizes.medium, sizes.small, sizes.tiny].find((s) => s && safeUrl(s.url));
      if (!id || !pick) continue;
      out.push({ ...base, id, kind: 'video', name: tags || 'Pixabay video', thumb: safeUrl(pick.thumbnail) || '', src: safeUrl(pick.url),
        ...(num(pick.width) !== undefined ? { width: num(pick.width) } : {}), ...(num(pick.height) !== undefined ? { height: num(pick.height) } : {}),
        ...(num(h.duration) !== undefined ? { duration: num(h.duration) } : {}),
        credit, ...(safeUrl(h.pageURL) ? { landingUrl: safeUrl(h.pageURL) } : {}), attribution: `Video by ${credit} from Pixabay` });
    }
  }
  return out;
}
