// Pure brand-DNA prompts, parsers and assembly (no network, no browser APIs), so server code can use them too.
// brandAnalyzer.js re-exports them and keeps the scrape and model calls.

import { pickPalette } from './colors.js';

export const TEXT_PROMPT = `You are a brand analyst. Given the website content below, extract the brand DNA as STRICT JSON only (no commentary, no markdown). Use this exact shape:
{
  "brand_name": "string",
  "industry": "string",
  "tagline": "string",
  "value_proposition": "string",
  "tone_of_voice": ["3-5 trait words"],
  "brand_personality": ["3-5 trait words"],
  "target_audience": "one sentence",
  "key_messages": ["3-5 short messages"],
  "imagery_style": "professional | casual | illustrated | cinematic | minimalist | editorial",
  "layout_style": "modern | classic | minimalist | bold | editorial"
}

WEBSITE TITLE: {{title}}
META DESCRIPTION: {{description}}
BODY TEXT (truncated):
{{body}}`;

export const VISION_PROMPT = `Analyze this website screenshot and return STRICT JSON only (no markdown, no commentary):
{
  "primary_colors": ["#hex","#hex","#hex"],
  "secondary_colors": ["#hex","#hex"],
  "typography": "serif | sans-serif | modern | classic | display",
  "logo_style": "wordmark | icon | combination",
  "imagery_style": "professional | casual | illustrated | cinematic | minimalist | editorial",
  "layout_style": "modern | classic | minimalist | bold | editorial",
  "brand_vibe": ["3-5 vibe words"]
}`;

export function parseJSON(text) {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const candidate = fenced ? fenced[1] : text;
  const m = candidate.match(/\{[\s\S]*\}/);
  if (!m) throw new Error(`No JSON in LLM response: ${text.slice(0, 200)}`);
  return JSON.parse(m[0]);
}

export const asString = (v, fallback = '') => (typeof v === 'string' ? v : fallback);
export const asStringArray = (v) =>
  Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [];

export function dedupHex(...lists) {
  const out = [];
  for (const list of lists) {
    for (const c of list) {
      if (c && !out.includes(c.toLowerCase())) out.push(c.toLowerCase());
    }
  }
  return out;
}

/** The text prompt for a scraped site (shared by the studio and the MCP). */
export function buildBrandTextPrompt(site) {
  return TEXT_PROMPT
    .replace('{{title}}', site.title)
    .replace('{{description}}', site.description)
    .replace('{{body}}', site.bodyText);
}

/** Combine the scrape, the text model's JSON and the optional vision JSON into a brand record. */
export function assembleBrand({ id, url, site, text, vision = {}, screenshotUrl = null, now = new Date().toISOString() }) {
  const sitePalette = pickPalette(site.rawColors);
  const primaryColors = dedupHex(sitePalette.primary, asStringArray(vision.primary_colors)).slice(0, 5);
  const secondaryColors = dedupHex(sitePalette.secondary, asStringArray(vision.secondary_colors)).slice(0, 5);
  const logoUrl = site.logoCandidates[0] || site.ogImage || site.favicon;
  const brandName = asString(text.brand_name) || new URL(url).hostname.replace(/^www\./, '');
  return {
    id,
    url,
    brandName,
    industry: asString(text.industry),
    tagline: asString(text.tagline),
    valueProposition: asString(text.value_proposition),
    toneOfVoice: asStringArray(text.tone_of_voice),
    brandPersonality: [...new Set([...asStringArray(text.brand_personality), ...asStringArray(vision.brand_vibe)])],
    targetAudience: asString(text.target_audience),
    keyMessages: asStringArray(text.key_messages),
    primaryColors,
    secondaryColors,
    fonts: site.fonts,
    logoUrl,
    screenshotUrl,
    // Media found on the site, kept so Photo Studio / Animate can offer it as source material.
    siteImages: site.images || [],
    siteVideos: site.videos || [],
    imageryStyle: asString(vision.imagery_style) || asString(text.imagery_style),
    layoutStyle: asString(vision.layout_style) || asString(text.layout_style),
    createdAt: now,
    updatedAt: now,
  };
}
