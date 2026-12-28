// src/lib/outreach/webFonts.js
//
// A prospect's own font on the thumbnail text, when it is a Google Font. Google Fonts are open-licence (SIL Open Font
// Licence or Apache 2.0), so using one on a thumbnail is allowed; any other custom font needs a font file and a licence
// we do not have, so it is never loaded. The browser's own font loading (the CSS Font Loading API) fetches the font
// file once and keeps it for the session; the only thing sent to Google is the font's name. Nothing else leaves the page.
//
// Only names on the list below are ever requested, so a font name read from a website cannot make this fetch a
// different address.
export const GOOGLE_FONTS = Object.freeze([
  'Inter', 'Roboto', 'Open Sans', 'Lato', 'Montserrat', 'Poppins', 'Playfair Display', 'Merriweather', 'Raleway', 'Nunito',
  'Oswald', 'Source Sans 3', 'Work Sans', 'DM Sans', 'Rubik', 'Bebas Neue', 'Lora', 'PT Sans', 'Noto Sans', 'Barlow',
  'Manrope', 'Quicksand', 'Karla', 'Mulish', 'Josefin Sans', 'Cabin', 'Libre Baskerville', 'Archivo', 'Space Grotesk',
  'Outfit', 'Plus Jakarta Sans', 'Fira Sans', 'Heebo', 'IBM Plex Sans', 'Crimson Text', 'Cormorant Garamond', 'Anton',
  'Lexend', 'Urbanist', 'Bitter', 'Roboto Slab', 'Roboto Condensed', 'Ubuntu', 'Titillium Web', 'Arimo', 'Hind',
]);

/** The listed spelling of a Google Font name, or '' when it is not one we load. */
export const googleFontName = (name) => { const n = String(name || '').trim().toLowerCase(); return GOOGLE_FONTS.find((f) => f.toLowerCase() === n) || ''; };

/** The address that returns the font's CSS: one weight, only listed names (the name is never taken from a website as is). */
export const fontCssUrl = (name, weight = 800) => {
  const f = googleFontName(name);
  return f ? `https://fonts.googleapis.com/css2?family=${encodeURIComponent(f).replace(/%20/g, '+')}:wght@${weight}&display=swap` : '';
};

/** The first font file address in Google's CSS, only if it is on Google's font host. */
export const fontFileFromCss = (css) => {
  const m = /url\((https:\/\/fonts\.gstatic\.com\/[^)\s'"]+)\)/.exec(String(css || ''));
  return m ? m[1] : '';
};

const loaded = new Map(); // listed name → Promise<boolean>

/**
 * Make `name` usable by the canvas. Resolves true when it is ready, false when it is not a listed Google Font or could not
 * be loaded (the thumbnail then keeps its normal font). Never throws.
 */
export function loadWebFont(name, { fetchImpl = globalThis.fetch?.bind(globalThis), FontFaceImpl = globalThis.FontFace, doc = globalThis.document, weight = 800 } = {}) {
  const f = googleFontName(name);
  if (!f || !fetchImpl || !FontFaceImpl || !doc?.fonts) return Promise.resolve(false);
  if (loaded.has(f)) return loaded.get(f);
  const p = (async () => {
    try {
      const res = await fetchImpl(fontCssUrl(f, weight));
      if (!res.ok) return false;
      const file = fontFileFromCss(await res.text());
      if (!file) return false;
      const face = new FontFaceImpl(f, `url(${file})`, { weight: String(weight) });
      await face.load();
      doc.fonts.add(face);
      return true;
    } catch { return false; }
  })().then((ok) => { if (!ok) loaded.delete(f); return ok; }); // a failure may be tried again later
  loaded.set(f, p);
  return p;
}

export const _clearFontCache = () => loaded.clear();
