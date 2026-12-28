/**
 * A Lottie file is chosen by the author of a video but drawn on this site for whoever is watching, and lottie-web runs part of it:
 * a property's "x" is an After Effects expression that it passes to eval(), and a font's address becomes a stylesheet on the page.
 * Every file goes through here before lottie-web sees it. The drawn values and keyframes stay, so the animation still plays;
 * only motion that exists purely as an expression stops.
 */
const PROTOTYPE_KEYS = ['__proto__', 'constructor', 'prototype'];

// "x" is also an easing curve (numbers) and one half of a split position (a property object); an expression is anything else. An array counts
// too: lottie-web joins it into the same eval().
const isNumbers = (v) => typeof v === 'number' || (Array.isArray(v) && v.every(isNumbers));
const isPlain = (v) => {
  if (v === null || typeof v !== 'object') return false;
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
};

const FONT_HOSTS = { g: 'fonts.googleapis.com', t: 'use.typekit.net' };
/** The font's address when lottie-web may load it, else null. Its order of checks is the one in lottie-web's FontManager. */
function fontAddress(font) {
  const kind = font.fOrigin === 'p' || font.origin === 3 ? 'p' : font.fOrigin === 'g' || font.origin === 1 ? 'g' : font.fOrigin === 't' || font.origin === 2 ? 't' : null;
  // Both are written into CSS text or a selector, so neither may hold a character that ends the value.
  if (!kind || typeof font.fPath !== 'string' || typeof font.fFamily !== 'string' || /["'(){};\\<>@\n\r]/.test(font.fFamily) || /["'()\\<>\s]/.test(font.fPath)) return null;
  let url;
  try { url = new URL(font.fPath); } catch { return null; }
  if (url.protocol === 'http:') url.protocol = 'https:';
  if (url.protocol !== 'https:' || (FONT_HOSTS[kind] && url.host !== FONT_HOSTS[kind])) return null;
  return url.href;
}

/** Takes everything that runs out of a Lottie animation, in place, and returns it. */
export function makeLottieSafe(data) {
  const seen = new WeakSet();   // lottie-web links the objects it has used to each other
  const stack = [data];
  while (stack.length) {
    const node = stack.pop();
    if (!Array.isArray(node) && !isPlain(node)) continue;
    if (seen.has(node)) continue;
    seen.add(node);
    if (!Array.isArray(node)) {
      for (const key of PROTOTYPE_KEYS) if (Object.hasOwn(node, key)) delete node[key];
      if (Object.hasOwn(node, 'x') && !isNumbers(node.x) && !isPlain(node.x)) delete node.x;
    }
    for (const key of Object.keys(node)) if (typeof node[key] === 'object') stack.push(node[key]);
  }
  const fonts = isPlain(data) && isPlain(data.fonts) ? data.fonts.list : null;
  for (const font of Array.isArray(fonts) ? fonts : []) {
    if (!isPlain(font) || !font.fPath) continue;
    const address = fontAddress(font);
    if (address) font.fPath = address; else delete font.fPath;
  }
  return data;
}
