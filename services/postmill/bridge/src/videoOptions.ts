/**
 * Pure helpers for the Bulk Create dialog's "Personalized video (SmartVideo)" output. No React, no DOM, so they are unit
 * tested here and copied verbatim into the Postmill frontend by the patch.
 */
import {
  type BridgeField, type CapabilitiesPayload, type FactoryModeId, type RowDelivery, type StartBatchPayload, type VideoAspect, type VideoFieldTarget,
  VIDEO_FIELDS, isSpendAuthorization, type SpendRefusedCode,
} from './protocol';

/** Header guesses; mirrors `inferFieldTarget` in bulkVideoFactory.ts so the person sees the same suggestions in both places. */
const GUESSES: Array<[RegExp, VideoFieldTarget]> = [
  [/^(business|company|brand)?[ _-]*name$|^business$|^company$/i, 'businessName'],
  [/logo/i, 'logoUrl'], [/product.*(image|photo|url)|^product[ _-]?image/i, 'productUrl'], [/service.*(image|photo|url)/i, 'serviceUrl'],
  [/background|bg[ _-]?(video|image)/i, 'backgroundUrl'], [/audio|music|sound/i, 'audioUrl'],
  [/(primary|brand)[ _-]*colou?r|^colou?r$/i, 'primaryColor'], [/accent/i, 'accentColor'], [/text[ _-]*colou?r/i, 'textColor'],
  [/head(line)?|title/i, 'headline'], [/offer|promo|deal|discount/i, 'offer'], [/cta|call[ _-]*to[ _-]*action|button/i, 'cta'],
  [/phone|tel/i, 'phone'], [/web(site)?|url|domain/i, 'website'], [/email|handle|contact/i, 'contactExtra'],
];

/** target -> column header ('' = not used). A header or a field name that matches wins; each header is used at most once. */
export function inferVideoFieldMap(headers: string[], fields: readonly BridgeField[] = VIDEO_FIELDS): Record<string, string> {
  const wanted = new Set<string>(fields.map((f) => f.target));
  const out: Record<string, string> = Object.fromEntries(fields.map((f) => [f.target, '']));
  const used = new Set<string>();
  const claim = (target: VideoFieldTarget, header: string) => {
    if (!wanted.has(target) || out[target] || used.has(header)) return;
    out[target] = header;
    used.add(header);
  };
  for (const header of headers) {
    const exact = fields.find((f) => f.target.toLowerCase() === header.trim().toLowerCase() || f.label.toLowerCase() === header.trim().toLowerCase());
    if (exact) claim(exact.target, header);
  }
  for (const header of headers) {
    if (used.has(header)) continue;
    for (const [re, target] of GUESSES) if (re.test(header.trim())) { claim(target, header); break; }
  }
  return out;
}

/** Re-key the spreadsheet rows by video field using the person's column choices. Unmapped fields are left out. */
export function buildVideoRows(
  sourceRows: Array<Record<string, string>>,
  columnFor: Record<string, string>,
): { rows: Array<Record<string, string>>; fieldMap: Record<string, VideoFieldTarget | null> } {
  const targets = Object.entries(columnFor).filter(([target, column]) => !!column && VIDEO_FIELDS.some((f) => f.target === target)) as Array<[VideoFieldTarget, string]>;
  return {
    rows: sourceRows.map((row) => Object.fromEntries(targets.map(([target, column]) => [target, String(row[column] ?? '')]))),
    fieldMap: Object.fromEntries(targets.map(([target]) => [target, target])),
  };
}

/**
 * The plain sentence for a spend cap that stopped the authorization (patch 0148), or null when the host gave no known reason. The dialog shows it
 * next to the disabled Hybrid and Full (translated by its own catalog keys; this English text is their fallback). It never contains an amount.
 */
export function spendRefusedMessage(code: SpendRefusedCode | undefined): string | null {
  if (code === 'daily_cap') return 'Daily spend limit reached. Try again tomorrow or contact support.';
  if (code === 'monthly_cap') return 'Monthly spend limit reached. Try again next month or contact support.';
  if (code === 'ledger_unavailable') return 'AI is temporarily unavailable. Try again later.';
  return null;
}

export interface ModeAvailability { enabled: boolean; reason?: string }
/** Free is always on. Hybrid and Full stay off until the host supplies a valid spend authorization (and offers paid generation). */
export function videoModeAvailability(caps: Pick<CapabilitiesPayload, 'modes' | 'spendAuthorization'> & Partial<Pick<CapabilitiesPayload, 'spendRefused'>> | null): Record<FactoryModeId, ModeAvailability> {
  const authorized = !!caps && isSpendAuthorization(caps.spendAuthorization);
  const off = (mode: 'hybrid' | 'full'): ModeAvailability => {
    if (!caps) return { enabled: false, reason: 'Connect to SmartVideo first.' };
    if (!authorized) return { enabled: false, reason: spendRefusedMessage(caps.spendRefused) ?? 'Needs a spend authorization from SmartVideo.' };
    if (!caps.modes[mode]) return { enabled: false, reason: 'Paid generation is not available in this workspace.' };
    return { enabled: true };
  };
  return { free: { enabled: true }, hybrid: off('hybrid'), full: off('full') };
}

export interface StartInputs {
  caps: CapabilitiesPayload | null;
  rowCount: number;
  columnFor: Record<string, string>;
  aspects: VideoAspect[];
  masterId: string;
  mode: FactoryModeId;
  /**
   * Render only this many rows now (0 = create the projects only). Needs the host's `render-rows` feature; leave out to render every row.
   * Ignored when the host cannot approve rows later.
   */
  renderFirst?: number;
}
/** Why the Start button is disabled (empty = ready). */
export function videoStartBlockers(i: StartInputs): string[] {
  const out: string[] = [];
  if (!i.caps) out.push('Not connected to SmartVideo.');
  if (i.rowCount === 0) out.push('Load a spreadsheet.');
  for (const f of VIDEO_FIELDS) if (f.required && !i.columnFor[f.target]) out.push(`Map a column to "${f.label}".`);
  if (i.aspects.length === 0) out.push('Choose at least one aspect ratio.');
  if (i.caps && i.caps.masters.length > 0 && !i.caps.masters.some((m) => m.id === i.masterId)) out.push('Choose a master video.');
  if (i.caps && i.caps.masters.length === 0) out.push('SmartVideo has no master video to personalize.');
  if (i.caps && !videoModeAvailability(i.caps)[i.mode].enabled) out.push('The selected mode is not available.');
  return out;
}

export function buildStartPayload(i: StartInputs & { sourceRows: Array<Record<string, string>>; nameBase?: string }): StartBatchPayload {
  const { rows, fieldMap } = buildVideoRows(i.sourceRows, i.columnFor);
  return {
    masterId: i.masterId, mode: i.mode, aspectRatios: i.aspects, fieldMap, rows,
    ...(i.nameBase ? { nameBase: i.nameBase.slice(0, 200) } : {}),
    ...(i.renderFirst !== undefined && i.caps?.features?.includes('render-rows') ? { renderFirst: Math.max(0, Math.min(Math.floor(i.renderFirst), i.rowCount)) } : {}),
  };
}

// ---- Downloading a finished video ---------------------------------------------------------------------------------------

/** A readable, header-safe file name for a finished row ("Bright-Smile-Dental-16x9.mp4"). */
export function videoDownloadName(row: { rowIndex: number; aspect: VideoAspect | null; label: string }, extension = 'mp4'): string {
  const slug = row.label.normalize('NFKD').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || `row-${row.rowIndex + 1}`;
  const ext = extension.replace(/[^A-Za-z0-9]/g, '').slice(0, 8) || 'mp4';
  return `${slug}${row.aspect ? `-${row.aspect.replace(':', 'x')}` : ''}.${ext}`;
}

export type VideoDownloadMethod = 'attachment-link' | 'fetch' | 'open-only';
/**
 * How a finished video can be downloaded from another origin (browsers ignore `<a download>` across origins):
 *  - `attachment-link`: the host supplied a `downloadUrl` the storage server serves as an attachment; a plain link is enough, no CORS.
 *  - `fetch`: no such URL; try a CORS `fetch` into a blob. It works only if the storage server allows this origin (CORS) AND the page's
 *    Content-Security-Policy `connect-src` lists the storage origin (Postmill's production CSP does not, as of this writing). Neither is assumed:
 *    `fetchVideoBlob` reports the failure and the dialog falls back to the "Open video" link.
 *  - `open-only`: a `blob:` delivery that lives in the host window, so nothing can be fetched here.
 */
export function videoDownloadMethod(delivery: RowDelivery | undefined): VideoDownloadMethod {
  if (!delivery || delivery.kind !== 'uploaded') return 'open-only';
  return delivery.downloadUrl ? 'attachment-link' : 'fetch';
}

export type FetchVideoResult =
  | { ok: true; blob: Blob }
  | { ok: false; reason: 'blocked' | 'http' | 'incomplete'; message: string };
/** Fetch the file into memory for a "Download" click. Never throws; a CORS refusal, a network error and a short body are all reported. */
export async function fetchVideoBlob(delivery: RowDelivery, fetchImpl: (url: string, init?: Record<string, unknown>) => Promise<{ ok: boolean; status: number; blob(): Promise<Blob> }>): Promise<FetchVideoResult> {
  let res;
  try { res = await fetchImpl(delivery.url, { mode: 'cors', credentials: 'omit', referrerPolicy: 'no-referrer' }); }
  catch { return { ok: false, reason: 'blocked', message: 'Your browser blocked this download (the storage server or the page security policy does not allow it from here). Use Open video, then save the file from the new tab.' }; }
  if (!res.ok) return { ok: false, reason: 'http', message: `The file could not be downloaded (HTTP ${res.status}). Use Open video.` };
  let blob: Blob;
  try { blob = await res.blob(); } catch { return { ok: false, reason: 'blocked', message: 'The download was interrupted. Use Open video.' }; }
  if (blob.size === 0 || (delivery.bytes > 0 && blob.size !== delivery.bytes)) return { ok: false, reason: 'incomplete', message: 'The downloaded file was incomplete. Use Open video.' };
  return { ok: true, blob };
}
