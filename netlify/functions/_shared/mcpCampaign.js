// Campaign and brand-DNA steps for the MCP: the app's own prompts and reply parsers (src/lib/campaignPrompts.js, brandAnalysis.js).
// Pure and free. The model call itself (a text model on the owner's own key) is made by the MCP tool through the normal estimated
// generate path, so no operator key or hidden spend is involved here.
import { CAMPAIGN_GOALS, buildConceptsPrompt, buildCopyPrompt, buildImagePrompt, normalizeConcepts, normalizeCopy } from '../../../src/lib/campaignPrompts.js';
import { buildBrandTextPrompt, assembleBrand, parseJSON } from '../../../src/lib/brandAnalysis.js';
import { PLATFORMS } from '../../../src/lib/platforms.js';

export const CAMPAIGN_ACTIONS = { options: 'read', concepts_prompt: 'read', concepts_parse: 'read', copy_prompt: 'read', copy_parse: 'read', image_prompt: 'read', brand_prompt: 'read', brand_assemble: 'read' };
const reply = (statusCode, body) => ({ statusCode, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const err = (statusCode, message) => reply(statusCode, { error: { message } });
const MAX = 60_000;
const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) && JSON.stringify(v).length <= MAX ? v : null);
const text = (v) => (typeof v === 'string' && v.length <= MAX ? v : null);
const strs = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []);
const site = (s) => ({ title: String(s.title ?? ''), description: String(s.description ?? ''), bodyText: String(s.bodyText ?? ''), logoCandidates: strs(s.logoCandidates), ogImage: s.ogImage || null, favicon: s.favicon || null, fonts: strs(s.fonts), rawColors: strs(s.rawColors) });
const platformId = (v) => (PLATFORMS.some((p) => p.id === v) ? v : null);

export function createCampaignStudio() {
  return async function campaignStudio(body, who) {
    if (!who?.userId || who.userId === 'byok') return err(401, 'This needs a signed-in SmartVid MCP key.');
    const action = String(body?.action || '');
    if (!Object.hasOwn(CAMPAIGN_ACTIONS, action)) return err(400, 'Unknown action.');
    try {
      if (action === 'options') return reply(200, { goals: CAMPAIGN_GOALS, platforms: PLATFORMS.map((p) => ({ id: p.id, label: p.label, aspect: p.aspect })) });
      if (action === 'concepts_prompt') {
        const brand = obj(body?.brand); const goal = CAMPAIGN_GOALS.find((g) => g.value === body?.goal)?.value;
        if (!brand || !goal) return err(400, 'Give a brand object and a goal from campaign_options.');
        return reply(200, { prompt: buildConceptsPrompt(brand, goal, typeof body?.direction === 'string' ? body.direction.slice(0, 1000) : '') });
      }
      if (action === 'concepts_parse') { const t = text(body?.text); if (!t) return err(400, 'Give the model reply text.'); return reply(200, { concepts: normalizeConcepts(t) }); }
      if (action === 'copy_prompt' || action === 'image_prompt') {
        const brand = obj(body?.brand); const concept = obj(body?.concept); const platform = platformId(body?.platform);
        if (!brand || !concept || !platform) return err(400, 'Give a brand, a concept and a platform id from campaign_options.');
        if (action === 'copy_prompt') return reply(200, { prompt: buildCopyPrompt(brand, concept, { platform }) });
        const meta = PLATFORMS.find((p) => p.id === platform);
        return reply(200, { prompt: buildImagePrompt(brand, concept, { platform }, String(body?.headline ?? '').slice(0, 300), { noText: body?.no_text !== false }), aspect: meta.aspect });
      }
      if (action === 'copy_parse') {
        const t = text(body?.text); const platform = platformId(body?.platform);
        if (!t || !platform) return err(400, 'Give the model reply text and a platform id.');
        return reply(200, normalizeCopy(t, platform));
      }
      const s = obj(body?.site);
      if (!s) return err(400, 'Give the scraped site object (from brand_scrape).');
      if (action === 'brand_prompt') return reply(200, { prompt: buildBrandTextPrompt(site(s)) });
      const t = text(body?.text); const url = typeof body?.url === 'string' && /^https?:\/\/\S{3,2000}$/.test(body.url) ? body.url : null;
      if (!t || !url) return err(400, 'Give the site url and the model reply text.');
      return reply(200, { brand: assembleBrand({ id: `br_${Date.now().toString(36)}`, url, site: site(s), text: parseJSON(t), vision: {}, screenshotUrl: null }) });
    } catch (e) {
      return err(422, String(e?.message || 'Could not read that reply.').slice(0, 160));
    }
  };
}
