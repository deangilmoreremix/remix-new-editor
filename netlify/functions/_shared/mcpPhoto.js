// Photo Studio for the MCP: the app's own 30 presets and prompt builder (src/lib/photoStyles.js). Pure and free: it returns the
// prompt and the exact image_edit call the studio makes (nano-banana-2-edit with the product and logo as references), so the
// generation itself is one explicit, estimated image_edit call.
import { PHOTO_CATEGORIES, findStyle, buildPhotoshootPrompt } from '../../../src/lib/photoStyles.js';
export const PHOTO_ACTIONS = { presets: 'read', prompt: 'read' };
const reply = (statusCode, body) => ({ statusCode, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const err = (statusCode, message) => reply(statusCode, { error: { message } });
const https = (u) => typeof u === 'string' && /^https:\/\/\S{4,2000}$/.test(u);
const colors = (v) => (Array.isArray(v) ? v.slice(0, 8).map((x) => String(x).slice(0, 40)) : []);

export function createPhotoStudio() {
  return async function photoStudio(body, who) {
    if (!who?.userId || who.userId === 'byok') return err(401, 'This needs a signed-in SmartVid MCP key.');
    const action = String(body?.action || '');
    if (!Object.hasOwn(PHOTO_ACTIONS, action)) return err(400, 'Unknown action.');
    if (action === 'presets') {
      return reply(200, { categories: PHOTO_CATEGORIES.map((c) => ({ id: c.id, label: c.label, description: c.description, styles: c.styles.map((s) => ({ id: s.id, label: s.label, aspect: s.aspect })) })) });
    }
    const found = findStyle(String(body?.category || ''), String(body?.style || ''));
    if (!found) return err(400, 'Unknown category/style. Call photo_presets for the list.');
    if (!https(body?.product_image_url)) return err(400, 'Give the product photo as an https link (upload_file can make one).');
    const logo = body?.logo_url == null || body.logo_url === '' ? null : body.logo_url;
    if (logo && !https(logo)) return err(400, 'The logo must be an https link.');
    const direction = typeof body?.direction === 'string' ? body.direction.slice(0, 500) : '';
    const brand = { primaryColors: colors(body?.brand_colors), imageryStyle: typeof body?.imagery_style === 'string' ? body.imagery_style.slice(0, 200) : undefined };
    const resolution = ['1k', '2k', '4k'].includes(body?.resolution) ? body.resolution : '2k';
    const aspect = typeof body?.aspect === 'string' && body.aspect.length <= 8 ? body.aspect : found.style.aspect;
    const prompt = buildPhotoshootPrompt(found.style, brand, direction);
    return reply(200, {
      prompt,
      next: { tool: 'image_edit', model: 'nano-banana-2-edit', inputs: { prompt, images_list: [body.product_image_url, ...(logo && /\.(png|jpe?g|webp)(\?|$)/i.test(logo) ? [logo] : [])], aspect_ratio: aspect, resolution, output_format: 'png' } },
    });
  };
}
