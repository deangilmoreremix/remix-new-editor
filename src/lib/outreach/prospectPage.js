// src/lib/outreach/prospectPage.js
//
// A Video Page for one prospect, made from what was researched about that business and what you approved (VO page-from-prospect).
// It reuses the Video Pages builder (landingPages/businessPage.js) and the campaign's personal player as the page's video; it never
// publishes by itself, and it adds a picture only if you chose it on the Research card (a scene picture or the approved logo).
import { buildPageFromBusiness } from '../landingPages/businessPage.js';
import { recommendTemplates } from '../landingPages/templateMatch.js';
import { prePublishChecks } from '../landingPages/pageChecks.js';
import { chosenSlots } from './research/scenes.js';
import { landingLink } from './landingPage.js';

const https = (u) => (/^https:\/\/\S+$/i.test(String(u || '')) ? String(u) : '');

/**
 * The picture for the page's cover (and so its share preview): the prospect's still thumbnail, never the animated GIF (chat and social
 * previews do not animate it and some reject it). '' when only a GIF was made, so the page keeps its own cover.
 */
export function posterFor(link) {
  const isGif = (u) => /\.gif(\?|#|$)/i.test(u);
  return [link?.stillUrl, link?.thumbnailUrl].map(https).find((u) => u && !isGif(u)) || '';
}

/** What the prospect's page is built from: their research, plus the typed name when you changed it. */
function withOverrides(profile, record) {
  const p = JSON.parse(JSON.stringify(profile || {}));
  const typed = String(record?.overrides?.businessName || '').trim();
  if (typed) p.businessName = { ...(p.businessName || {}), value: typed.slice(0, 120), method: 'typed', sourceUrl: p.businessName?.sourceUrl || p.website || '' };
  return p;
}

/**
 * @returns {{ ok:boolean, reason?:string, title?:string, design?:string, editorData?:object, used?:string[], skipped?:string[], warnings?:string[], checks?:object }}
 * Not ok when the prospect has no researched business name (a page with nothing true to say is not made) or the campaign has no personal player yet.
 */
export function buildProspectPage({ profile, record, campaignUrl, posterUrl = '', logo = '', now = Date.now() }) {
  if (!https(campaignUrl)) return { ok: false, reason: 'Publish the campaign first: the page shows the prospect’s own video.' };
  const p = withOverrides(profile, record);
  const name = String(p.businessName?.value || '').trim();
  if (!name) return { ok: false, reason: 'Nothing was found for this prospect yet. Research them first.' };
  const approvedUrls = [...Object.values(chosenSlots(record)), https(logo)].filter(Boolean);
  const built = buildPageFromBusiness(p, { videoUrl: https(campaignUrl), posterUrl: https(posterUrl), approved: { assetUrls: approvedUrls, testimonials: [] }, now });
  if (!built.editorData?.content?.length) return { ok: false, reason: 'The research did not give enough to build a page.' };
  const design = recommendTemplates(p, { hasVideo: true, testimonialsAvailable: false })[0]?.id || 'clean';
  return { ok: true, title: `For ${name}`.slice(0, 200), design, editorData: built.editorData, used: built.used, skipped: built.skipped, warnings: built.warnings, checks: prePublishChecks(built.editorData, {}) };
}

/** The saved entry for a prospect's page. `published` stays false until the page is published in Video Pages. */
export function prospectPageEntry({ id, url, link = '', published = false, now = Date.now() }) {
  return { id: String(id), url: String(url), link: String(link || ''), published: published === true, at: new Date(now).toISOString() };
}

/** The prospect's personal link on their own page (their contact id and details), for when that page is live. */
export function prospectPageLink(entry, watchLink, contact, research = {}) {
  if (!entry?.published || !https(entry.url)) return '';
  try { return landingLink(entry.url, watchLink, contact, research); } catch { return ''; }
}
