/**
 * VP-026: make the brand fonts of the approved profile actually show. The page theme (root headingFont / bodyFont) stores only allow-listed keys from
 * fontChoices.js; their CSS stacks already end in a system fallback. This adds the browser side: ask the FontFace machinery (document.fonts.load) to
 * fetch the self-hosted face for each chosen key, never from a third-party host, and say per key whether it is ready or the fallback is in use.
 *
 *   brandFontKeys(rootProps)                       the distinct allow-listed font keys a page's theme uses
 *   ensureBrandFonts(keys, { doc, timeoutMs })     -> [{ key, family, status: 'loaded' | 'fallback' | 'unsupported' }]; never throws, never waits past the timeout
 */
import { FONT_CSS, fontStack } from '../puck/fontChoices.js';

export const brandFontKeys = (rootProps) => [...new Set([rootProps?.headingFont, rootProps?.bodyFont].filter((k) => typeof k === 'string' && k && Object.prototype.hasOwnProperty.call(FONT_CSS, k)))];

export async function ensureBrandFonts(keys, { doc = globalThis.document, timeoutMs = 3000 } = {}) {
  const list = [...new Set((keys || []).filter((k) => typeof k === 'string' && k))];
  return Promise.all(list.map(async (key) => {
    const stack = fontStack(key);
    if (!stack) return { key, family: '', status: 'unsupported' };
    const family = stack.split(',')[0].trim();
    if (!doc?.fonts?.load) return { key, family, status: 'fallback' };   // no FontFace support: the stack's system fallback is used
    try {
      const faces = await Promise.race([doc.fonts.load(`16px ${family}`), new Promise((r) => setTimeout(() => r(null), timeoutMs))]);
      return { key, family, status: Array.isArray(faces) && faces.length ? 'loaded' : 'fallback' };
    } catch { return { key, family, status: 'fallback' }; }
  }));
}
