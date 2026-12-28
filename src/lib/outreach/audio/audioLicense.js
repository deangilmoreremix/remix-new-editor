// src/lib/outreach/audio/audioLicense.js
//
// Licence rules and credit text for library audio. Asset licences are one thing (what the CC licence on THIS file allows); a provider's
// API terms are another (what we may do with their API). This file is only about the asset.
//
//   default (commercial)   CC0, public domain (PDM / PD), CC BY.            Attribution is kept for BY.
//   opt-in                 CC BY-SA. Off by default: ShareAlike can reach a video that mixes the track, so it is never chosen for a customer.
//   never                  NC, ND, "sampling+", unknown, non-free, anything without a licence we can name.
//   generated / uploaded   made here (original) / the customer's own file (they confirm they hold the rights).
import { licenseTerms, attributionText, httpsOnly } from '../../../../netlify/functions/_shared/mediaLicense.js';

export const COMMERCIAL_CODES = Object.freeze(['cc0', 'pdm', 'by']);
export const WITH_SHARE_ALIKE_CODES = Object.freeze(['cc0', 'pdm', 'by', 'by-sa']);

const LABEL = { cc0: 'CC0 1.0', pdm: 'Public Domain Mark 1.0', by: 'CC BY', 'by-sa': 'CC BY-SA' };
const DEED = { cc0: 'https://creativecommons.org/publicdomain/zero/1.0/', pdm: 'https://creativecommons.org/publicdomain/mark/1.0/' };

export const licenseLabel = (code, version) => (code === 'cc0' || code === 'pdm' ? LABEL[code] : `${LABEL[code] || String(code).toUpperCase()}${version ? ` ${version}` : ''}`);
export function licenseUrl(code, version, given = '') {
  const u = httpsOnly(given);
  if (u) return u;
  if (DEED[code]) return DEED[code];
  return code === 'by' || code === 'by-sa' ? `https://creativecommons.org/licenses/${code}/${version || '4.0'}/` : '';
}

/** May this licence be offered? `allowShareAlike` is the customer's explicit opt-in. */
export function licenceAllowed(raw, version, { allowShareAlike = false } = {}) {
  const t = licenseTerms(raw, version);
  return (allowShareAlike ? WITH_SHARE_ALIKE_CODES : COMMERCIAL_CODES).includes(t.code) && t.commercialOk && t.modifyOk;
}

/** The licence record stored with an inserted asset (project data only: no table, no new store). */
export function licenseRecord(item, { modification = '' } = {}) {
  if (item?.license?.kind === 'generated' || item?.license?.kind === 'uploaded') return { ...item.license, modification };
  const t = licenseTerms(item?.license?.code || item?.licenseCode, item?.license?.version || item?.licenseVersion);
  const label = licenseLabel(t.code, t.version);
  const url = licenseUrl(t.code, t.version, item?.license?.url || item?.licenseUrl);
  const title = String(item?.name || '').slice(0, 120);
  const creator = String(item?.creator || item?.user || '').slice(0, 120);
  const provider = providerLabel(item).slice(0, 60);
  return {
    kind: 'cc', code: t.code, version: t.version, label, url, provider, title, creator,
    creatorUrl: httpsOnly(item?.creatorUrl), sourceUrl: httpsOnly(item?.landingUrl || item?.pageURL),
    attributionRequired: t.attributionRequired, shareAlike: t.shareAlike,
    attribution: t.attributionRequired || t.code === 'pdm' ? attributionText({ title, creator, license: label, licenseUrl: url, provider }) : '',
    modification: String(modification || '').slice(0, 200),
  };
}

const PROVIDER_LABEL = { openverse: 'Openverse', wikimedia: 'Wikimedia Commons' };
/** "Openverse (jamendo)" / "Wikimedia Commons": where the file was found, for the credit line. */
export const providerLabel = (item) => `${PROVIDER_LABEL[item?.provider] || String(item?.provider || '')}${item?.provider === 'openverse' && item?.origin ? ` (${item.origin})` : ''}`.trim();

export const uploadedLicense = (name) => ({ kind: 'uploaded', code: 'uploaded', label: 'Your own file', title: String(name || '').slice(0, 120), creator: '', provider: '', url: '', sourceUrl: '', attributionRequired: false, attribution: '', modification: '' });

/** A stored licence record, cleaned (https links only, short strings). null when it is not a record. */
export function normalizeLicense(l) {
  if (!l || typeof l !== 'object' || !['cc', 'generated', 'uploaded'].includes(l.kind)) return null;
  const s = (v, n) => String(v || '').slice(0, n);
  return {
    kind: l.kind, code: s(l.code, 20), version: s(l.version, 10), label: s(l.label, 60), url: httpsOnly(l.url), provider: s(l.provider, 60),
    title: s(l.title, 120), creator: s(l.creator, 120), creatorUrl: httpsOnly(l.creatorUrl), sourceUrl: httpsOnly(l.sourceUrl),
    attributionRequired: !!l.attributionRequired, shareAlike: !!l.shareAlike, attribution: s(l.attribution, 500), modification: s(l.modification, 200),
  };
}

/** "Trimmed, faded in, looped…" as a short note for the licence record (CC BY asks that changes are indicated). */
export function modificationNote(a = {}, { ducked = false } = {}) {
  const parts = [];
  if (a.trimIn > 0) parts.push('trimmed');
  if (a.fadeIn > 0 || a.fadeOut > 0) parts.push('faded');
  if (a.loop) parts.push('looped');
  if (ducked) parts.push('lowered under speech');
  parts.push('mixed with other audio');
  return `${parts[0][0].toUpperCase()}${parts.join(', ').slice(1)}`;
}

/** Every credit line needed for a finished video, one per distinct asset: music first, then sound effects. Own and generated audio need none. */
export function creditsFor(edit) {
  const out = []; const seen = new Set();
  const ducked = !!edit?.audio?.duck?.on;
  const add = (what, a, isMusic) => {
    const l = normalizeLicense(a?.license);
    if (!l || l.kind !== 'cc' || !l.attribution) return;
    const key = `${l.sourceUrl || ''}|${l.title}|${l.creator}|${l.label}`; // the same asset used twice is one credit; two assets that share a title and creator are two
    if (seen.has(key)) return; seen.add(key);
    const note = modificationNote(a, { ducked: ducked && isMusic });
    out.push({ what, text: `${l.attribution}. ${note}.`, sourceUrl: l.sourceUrl, required: l.attributionRequired });
  };
  if (edit?.audio?.music) add('Music', edit.audio.music, true);
  (edit?.audio?.sfx || []).forEach((s) => add('Sound effect', s));
  return out;
}

/** The text to paste into the video's description or page: "Audio credits" and one line per asset. Empty when nothing needs a credit. */
export function attributionSummary(edit) {
  const list = creditsFor(edit);
  if (!list.length) return '';
  return `Audio credits\n${list.map((c) => `- ${c.what}: ${c.text}${c.sourceUrl ? ` (${c.sourceUrl})` : ''}`).join('\n')}`;
}
