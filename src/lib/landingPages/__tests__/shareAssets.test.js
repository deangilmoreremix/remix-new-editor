import { describe, expect, it } from 'vitest';
import QR from 'qrcode';
import { brandColors, contrastRatio, qrInk, recolorQr, shareCardSvg, wrapLines } from '../enhance/shareAssets.js';

describe('branded sharing assets (VP-114)', () => {
  it('reads the design colours and falls back to neutral ones for anything that is not a #rrggbb colour', () => {
    expect(brandColors({ editor: { root: { props: { accent: '#b02a37', background: '#fff8f0', text: '#222222' } } } })).toEqual({ accent: '#b02a37', bg: '#fff8f0', text: '#222222' });
    expect(brandColors({ editor: { root: { props: { accent: 'red; } body { x', background: 'url(x)', text: 5 } } } })).toEqual({ accent: '#1d4ed8', bg: '#ffffff', text: '#0f172a' });
    expect(brandColors(undefined).accent).toBe('#1d4ed8');
  });
  it('keeps a QR colour only when it has at least 4.5:1 against white, otherwise near-black', () => {
    expect(qrInk('#b02a37')).toBe('#b02a37');
    expect(qrInk('#ffee00')).toBe('#111827');
    expect(qrInk('not a colour')).toBe('#111827');
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 0);
  });
  it('recolours a real QR drawing without changing its modules', async () => {
    const svg = await QR.toString('https://smartvid.app/p/abc12345', { type: 'svg', errorCorrectionLevel: 'M', margin: 2 });
    const out = recolorQr(svg, '#b02a37');
    expect(out).toContain('stroke="#b02a37"'); expect(out).not.toContain('#000000');
    expect(out.replace(/#b02a37/g, '#000000')).toBe(svg);
    expect(recolorQr(svg, '#ffee00')).toContain('stroke="#111827"');
  });
  it('wraps a title into at most three lines and marks a cut', () => {
    expect(wrapLines('Short title', 26, 3)).toEqual(['Short title']);
    const l = wrapLines('A very long headline that keeps going and going well past three lines of text for sure yes', 20, 3);
    expect(l.length).toBeLessThanOrEqual(3); expect(l.every((x) => x.length <= 20)).toBe(true); expect(l[l.length - 1].endsWith('\u2026')).toBe(true);
  });
  it('builds a 1200x630 card that holds the title, business, link and the QR, and escapes everything typed', async () => {
    const qr = recolorQr(await QR.toString('https://smartvid.app/p/abc12345', { type: 'svg', margin: 1 }), '#b02a37');
    const svg = shareCardSvg({ title: 'Winter menu <script>alert(1)</script> & more', business: 'Luna "Trattoria"', line: 'Watch the video', host: 'https://smartvid.app/p/abc12345', colors: { accent: '#b02a37', bg: '#fff8f0', text: '#222222' }, qrSvg: qr });
    expect(svg).toContain('width="1200" height="630"'); expect(svg).toContain('#b02a37'); expect(svg).toContain('smartvid.app/p/abc12345');
    expect(svg).not.toContain('<script'); expect(svg).toContain('&lt;'); expect(svg).toContain('Luna &quot;Trattoria&quot;');
    expect((svg.match(/<svg/g) || []).length).toBe(2); expect(svg).toContain('stroke="#b02a37"');
    expect(svg).not.toMatch(/href=|<image|<foreignObject|onload/i);
  });
  it('picks readable text and badge colours, and works with no QR and no business name', () => {
    const dark = shareCardSvg({ title: 'T', colors: { accent: '#ffee00', bg: '#101010', text: '#202020' } });
    expect(dark).toContain('fill="#ffffff"'); expect((dark.match(/<svg/g) || []).length).toBe(1);
    const badge = shareCardSvg({ title: 'T', business: 'Yellow Co', colors: { accent: '#ffee00' } });
    expect(badge).toMatch(/fill="#0f172a">Yellow Co/);
  });
  it('ignores a QR drawing that holds anything but plain paths', () => {
    const bad = '<svg viewBox="0 0 5 5"><script>x</script><path stroke="#000000" d="M0 0h5" onload="x"/></svg>';
    const svg = shareCardSvg({ title: 'T', qrSvg: bad });
    expect(svg).not.toContain('script'); expect(svg).not.toContain('onload'); expect((svg.match(/<svg/g) || []).length).toBe(1);
  });
});
