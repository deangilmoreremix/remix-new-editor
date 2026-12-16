// src/lib/brandAnalyzer.js
// Brand DNA extraction — ports Open-Pomelli's brand-analyzer.ts.
// Uses the repo's existing MuapiClient (proxied through Supabase edge functions).

import { muapi } from './muapi.js';
import { generateId } from './brandStore.js';
import { VISION_PROMPT, parseJSON, asString, asStringArray, dedupHex, buildBrandTextPrompt, assembleBrand } from './brandAnalysis.js';

// Production scraper — calls the backend /api/scrape endpoint.
// Falls back to a minimal stub if the backend is unreachable.
export async function scrapeSite(url) {
  // /api/scrape is served by this site's own Netlify function. VITE_BACKEND_URL points at the Render
  // backend, which has no such route, so it is not used here; set VITE_SCRAPE_URL to host it elsewhere.
  const scrapeBase = (import.meta.env?.VITE_SCRAPE_URL || '').replace(/\/$/, '');
  const scrapeUrl = scrapeBase ? `${scrapeBase}/api/scrape` : '/api/scrape';

  try {
    const res = await fetch(scrapeUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url }),
    });

    if (!res.ok) {
      throw new Error(`Scrape endpoint returned ${res.status}`);
    }

    const json = await res.json();
    if (!json.ok || !json.data) {
      throw new Error(json.error || 'Invalid scrape response');
    }

    const d = json.data;
    return {
      url: d.url || url,
      title: d.title || '',
      description: d.description || '',
      bodyText: d.bodyText || '',
      ogImage: d.ogImage || null,
      favicon: d.favicon || null,
      logoCandidates: d.logoCandidates || [],
      fonts: d.fonts || [],
      rawColors: d.rawColors || [],
      screenshot: d.screenshot || null,
      images: Array.isArray(d.images) ? d.images : [],
      videos: Array.isArray(d.videos) ? d.videos : [],
      blocked: d.blocked === true,
    };
  } catch (e) {
    console.warn('[brandAnalyzer] scrape failed, falling back to minimal:', e.message);
    return {
      url,
      title: '',
      description: '',
      bodyText: '',
      ogImage: null,
      favicon: null,
      logoCandidates: [],
      fonts: [],
      rawColors: [],
      screenshot: null,
      images: [],
      videos: [],
      blocked: false,
    };
  }
}

export async function analyzeBrand(url) {
  const site = await scrapeSite(url);

  // No scrape backend reachable (static hosting, local dev): let the model
  // work from the URL itself instead of returning an empty placeholder DNA.
  const scraped = !!(site.title || site.bodyText);
  if (!scraped) {
    const host = new URL(url).hostname.replace(/^www\./, '');
    site.title = host;
    site.description = `Website: ${url}`;
    site.bodyText = `The page content could not be fetched. Infer the brand DNA for ${url} (${host}) from the domain name and anything you know about this company. Keep answers plausible and specific.`;
    site.favicon = `${new URL(url).origin}/favicon.ico`;
  }

  let screenshotUrl = null;
  if (site.screenshot) {
    try {
      screenshotUrl = await muapi.uploadBrandAsset(site.screenshot, `screenshot-${Date.now()}.png`, 'image/png');
    } catch (e) {
      console.warn('[brandAnalyzer] screenshot upload failed:', e);
    }
  }

  const textPrompt = buildBrandTextPrompt(site);

  const [textRaw, visionRaw] = await Promise.all([
    muapi.text(textPrompt),
    screenshotUrl ? muapi.vision(VISION_PROMPT, screenshotUrl) : Promise.resolve('{}'),
  ]);

  return assembleBrand({ id: generateId(), url, site, text: parseJSON(textRaw), vision: parseJSON(visionRaw), screenshotUrl });
}

export { parseJSON, asString, asStringArray, dedupHex };
