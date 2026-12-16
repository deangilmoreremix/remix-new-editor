// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { createCanvas } from '@napi-rs/canvas';
import { thumbSettings } from '../thumbnail.js';
import { outreachData, outreachTemplates, templateNeedsQr, compileOutreach, outreachGifFrames } from '../../../features/personalization/components/social-publishing/thumbnail/designer/personalized/outreachBridge.ts';

describe('template look for outreach thumbnails', () => {
  it('keeps only a valid template id', () => {
    expect(thumbSettings({ template: 'website-spotlight' }).template).toBe('website-spotlight');
    expect(thumbSettings({ template: 'BAD ID <x>' }).template).toBe('');
    expect(thumbSettings({}).template).toBe('');
  });
  it('lists every template that can be drawn truthfully here, and not the QR card that needs a landing link', () => {
    const ids = outreachTemplates().map((t) => t.id);
    expect(ids).toHaveLength(29); expect(ids).not.toContain('qr-card');
  });
  it('offers all 30 once the prospects\' own links exist: the QR card joins, and only it needs a QR', () => {
    const all = outreachTemplates({ qr: true });
    expect(all).toHaveLength(30); expect(all.map((t) => t.id)).toContain('qr-card');
    expect(all.filter((t) => templateNeedsQr(t.id)).map((t) => t.id)).toEqual(['qr-card']);
  });
  it('draws the QR card with the picture it is given, and marks the QR as present', () => {
    expect(outreachData({ templateId: 'qr-card', contact: { company: 'Acme' }, qr: createCanvas(64, 64), width: 960, height: 540 }).qrUrl).not.toBe('');
    expect(outreachData({ templateId: 'qr-card', contact: { company: 'Acme' }, width: 960, height: 540 }).qrUrl).toBe('');
  });
  it('uses only what the prospect really has, never an invented name', () => {
    const d = outreachData({ templateId: 'personal-greeting', contact: { company: 'Acme' }, width: 960, height: 540 });
    expect(d.firstName).toBe(''); expect(d.businessName).toBe('Acme'); expect(d.logoUrl).toBe(''); expect(d.screenshotUrl).toBe('');
    const c = compileOutreach({ templateId: 'personal-greeting', contact: { company: 'Acme' }, width: 960, height: 540 });
    const all = c.project.layers.filter((l) => l.kind === 'text').map((l) => l.text).join(' ');
    expect(all).not.toMatch(/\{\{|Alex|Morgan|Sample/);
  });
  it('your own caption replaces the template wording', () => {
    const c = compileOutreach({ templateId: 'website-spotlight', contact: { firstName: 'Priya' }, headline: 'Priya, quick idea for you', width: 960, height: 540 });
    expect(c.text.headline).toBe('Priya, quick idea for you');
  });
  it('GIF frames: first equals the still and each frame carries the prospect message', () => {
    const frame = (n) => { const c = createCanvas(600, 338); const x = c.getContext('2d'); x.fillStyle = `hsl(${n * 40},70%,50%)`; x.fillRect(0, 0, 600, 338); return c; };
    const mk = (w, h) => { const c = createCanvas(w, h); const ctx = c.getContext('2d'); return { ctx, read: () => ctx.getImageData(0, 0, w, h).data }; };
    const input = { templateId: 'website-spotlight', contact: { firstName: 'Priya', company: 'Nair Dental' }, width: 600, height: 338 };
    const frames = outreachGifFrames(input, [frame(0), frame(1), frame(2), frame(3)], mk);
    expect(frames).toHaveLength(4);
    const still = outreachGifFrames(input, [frame(0), frame(0)], mk)[0];
    expect(Buffer.compare(Buffer.from(frames[0]), Buffer.from(still))).toBe(0);
    expect(Buffer.compare(Buffer.from(frames[0]), Buffer.from(frames[2]))).not.toBe(0);
  });
});

describe('loadOnce (template engine loading)', () => {
  it('keeps a successful load, and tries again after a failed one', async () => {
    const { loadOnce } = await import('../thumbnail.js');
    let calls = 0;
    const load = loadOnce(async () => { calls += 1; if (calls === 1) throw new Error('network blip'); return { ok: calls }; });
    await expect(load()).rejects.toThrow('network blip');
    await expect(load()).resolves.toEqual({ ok: 2 });
    await expect(load()).resolves.toEqual({ ok: 2 });
    expect(calls).toBe(2); // the failure was retried once, the success was not repeated
  });
  it('shares one in-flight load between callers', async () => {
    const { loadOnce } = await import('../thumbnail.js');
    let calls = 0;
    const load = loadOnce(async () => { calls += 1; return 'engine'; });
    expect(await Promise.all([load(), load(), load()])).toEqual(['engine', 'engine', 'engine']);
    expect(calls).toBe(1);
  });
});
