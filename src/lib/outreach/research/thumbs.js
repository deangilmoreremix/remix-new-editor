// apps/video-outreach/src/lib/outreach/research/thumbs.js
//
// Per-prospect thumbnail styling from what the USER chose on the research card: a brand colour (banner behind the words, with readable text) and a product or service
// picture shown behind the camera bubble. The existing thumbnail renderer draws it; nothing here draws anything. A recommendation is never applied by itself.
import { readableText } from './recommend.js';

const HEX = /^#[0-9a-f]{6}$/i;
const HTTPS = /^https:\/\/\S+$/i;

/**
 * @param {object|undefined} rec    the contact's research record
 * @param {object} settings         the campaign's thumbnail settings (thumbSettings())
 * @returns {{ settings:object, image:string, styled:boolean }}  `settings` is a copy; `image` is '' unless the user chose one
 */
export function thumbExtras(rec, settings) {
  const o = rec?.overrides || {};
  const color = HEX.test(String(o.color || '').trim()) ? String(o.color).trim().toLowerCase() : '';
  const image = HTTPS.test(String(o.thumbImage || '')) ? String(o.thumbImage) : '';
  const out = color ? { ...settings, bannerColor: color, textColor: readableText(color) } : settings;
  return { settings: out, image, styled: !!(color || image) };
}

/** Part of the de-duplication key: two prospects share a rendered thumbnail only when their styling is identical too. */
export const styleKey = (x) => `${x.settings.bannerColor}|${x.settings.textColor}`;
