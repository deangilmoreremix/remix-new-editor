/**
 * In-page measurement for the annotated screenshots. `domProbe` is SELF-CONTAINED (no imports, no closures) so it can be
 * serialised and run with page.evaluate in headless Chromium, or called directly against a jsdom window in tests.
 * It returns rectangles in CSS pixels relative to the document, never raw text beyond short labels.
 */
export function domProbe(opts) {
  const o = Object.assign({ minTap: 44, maxPerKind: 30, ctaPattern: 'book|schedule|reserve|appointment|quote|estimate|contact|call|order|buy|sign ?up|subscribe|start|try|enquire|inquire|apply|demo' }, opts || {});
  const doc = document; const win = window;
  const vw = win.innerWidth || doc.documentElement.clientWidth; const vh = win.innerHeight || doc.documentElement.clientHeight;
  const rectOf = (el) => { const r = el.getBoundingClientRect(); return { x: Math.round(r.left + (win.scrollX || 0)), y: Math.round(r.top + (win.scrollY || 0)), w: Math.round(r.width), h: Math.round(r.height) }; };
  const visible = (el) => { const r = el.getBoundingClientRect(); if (r.width < 1 || r.height < 1) return false; const s = win.getComputedStyle(el); return s.visibility !== 'hidden' && s.display !== 'none' && s.opacity !== '0'; };
  const lbl = (el) => String(el.getAttribute('aria-label') || el.textContent || el.getAttribute('alt') || el.getAttribute('title') || el.tagName).replace(/\s+/g, ' ').trim().slice(0, 40);
  const parse = (c) => { const m = /rgba?\(\s*(\d+)[ ,]+(\d+)[ ,]+(\d+)(?:[ ,/]+([\d.]+))?/.exec(c || ''); return m ? { r: +m[1], g: +m[2], b: +m[3], a: m[4] === undefined ? 1 : +m[4] } : null; };
  const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b); };
  const ratio = (a, b) => { const x = lum(a); const y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const bgOf = (el) => { for (let n = el; n && n.nodeType === 1; n = n.parentElement) { const c = parse(win.getComputedStyle(n).backgroundColor); if (c && c.a >= 0.99) return c; if (c && c.a > 0) return null; if (win.getComputedStyle(n).backgroundImage !== 'none') return null; } return { r: 255, g: 255, b: 255, a: 1 }; };

  const out = { viewport: { w: vw, h: vh }, docHeight: Math.round(doc.documentElement.scrollHeight), noAlt: [], tapTargets: [], contrast: [], ctaInFirstScreen: false, ctaRects: [], firstScreen: { x: 0, y: 0, w: vw, h: vh } };
  doc.querySelectorAll('img').forEach((img) => {
    if (out.noAlt.length >= o.maxPerKind || !visible(img)) return;
    if (!img.hasAttribute('alt') && !/^(presentation|none)$/.test(img.getAttribute('role') || '')) out.noAlt.push({ ...rectOf(img), label: (img.getAttribute('src') || 'image').split('/').pop().slice(0, 30) });
  });
  doc.querySelectorAll('a[href], button, input:not([type=hidden]), select, textarea, [role=button]').forEach((el) => {
    if (!visible(el)) return;
    const r = rectOf(el);
    const isInlineText = el.tagName === 'A' && win.getComputedStyle(el).display === 'inline' && el.closest('p, li, span, td');
    if (!isInlineText && out.tapTargets.length < o.maxPerKind && (r.w < o.minTap || r.h < o.minTap)) out.tapTargets.push({ ...r, label: lbl(el) });
    if (new RegExp(o.ctaPattern, 'i').test(lbl(el)) && (el.tagName === 'A' || el.tagName === 'BUTTON' || el.getAttribute('role') === 'button' || el.type === 'submit')) { out.ctaRects.push({ ...r, label: lbl(el) }); if (r.y < vh && r.y + r.h > 0) out.ctaInFirstScreen = true; }
  });
  const seen = new Set();
  doc.querySelectorAll('p, li, a, h1, h2, h3, h4, span, button, label, td').forEach((el) => {
    if (out.contrast.length >= o.maxPerKind || seen.has(el) || !visible(el)) return;
    const own = Array.from(el.childNodes).filter((n) => n.nodeType === 3 && n.textContent.trim().length > 2);
    if (!own.length) return; seen.add(el);
    const s = win.getComputedStyle(el); const fg = parse(s.color); const bg = bgOf(el);
    if (!fg || !bg || fg.a < 0.99) return;
    const size = parseFloat(s.fontSize) || 16; const bold = (parseInt(s.fontWeight, 10) || 400) >= 700;
    const need = size >= 24 || (size >= 18.66 && bold) ? 3 : 4.5; const got = ratio(fg, bg);
    if (got < need) out.contrast.push({ ...rectOf(el), label: lbl(el), ratio: Math.round(got * 10) / 10, need });
  });
  return out;
}
