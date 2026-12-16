/**
 * Pure helpers for the Bulk Create dialog's "Personalized video (SmartVideo)" output. No React, no DOM, so they are unit
 * tested here and copied verbatim into the Postmill frontend by the patch.
 */
import {
  type BridgeField, type CapabilitiesPayload, type FactoryModeId, type StartBatchPayload, type VideoAspect, type VideoFieldTarget,
  VIDEO_FIELDS, isSpendAuthorization,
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

export interface ModeAvailability { enabled: boolean; reason?: string }
/** Free is always on. Hybrid and Full stay off until the host supplies a valid spend authorization (and offers paid generation). */
export function videoModeAvailability(caps: Pick<CapabilitiesPayload, 'modes' | 'spendAuthorization'> | null): Record<FactoryModeId, ModeAvailability> {
  const authorized = !!caps && isSpendAuthorization(caps.spendAuthorization);
  const off = (mode: 'hybrid' | 'full'): ModeAvailability => {
    if (!caps) return { enabled: false, reason: 'Connect to SmartVideo first.' };
    if (!authorized) return { enabled: false, reason: 'Needs a spend authorization from SmartVideo.' };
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
  };
}
