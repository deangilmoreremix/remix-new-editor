import { describe, expect, it } from 'vitest';
import { createProject, addLayer, makeTextLayer, makeImageLayer, sanitizeProject, wrapText, breakLongWord, type DesignProject } from '../model';
import {
  asTemplate, customCategories, customTemplates, fieldsUsed, filterCustomTemplates, fitTextLayer, slotsUsed, templateForContact, templateKey, withoutTemplate,
} from '../personalized/customTemplates';
import { mergeFavorites, readRemote } from '../personalized/favoritesSync';
import { thumbDataFromContact } from '../personalized/data';
import type { SavedDesign } from '../personalized/savedDesigns';

// A measure with a fixed width per character, so wrapping and fitting are exact in node.
const measure = (t: string, font: string) => t.length * (Number(/(\d+(?:\.\d+)?)px/.exec(font)?.[1] ?? 16) * 0.5);

const base = (): DesignProject => {
  let p = createProject(1280, 720, {});
  p = addLayer(p, makeTextLayer(p, 'headline', 'Hi {{firstName}}, a video for {{businessName}}'));
  p = addLayer(p, makeImageLayer(p, 'https://example.com/sender-presenter.png', 400, 400, 'subject'));
  p = addLayer(p, makeImageLayer(p, 'https://example.com/placeholder-logo.png', 200, 100, 'logo'));
  p = addLayer(p, makeImageLayer(p, 'https://example.com/placeholder-site.png', 1200, 800, 'screenshot'));
  return p;
};
const saved = (name: string, at: number, project: DesignProject): SavedDesign => ({ id: `${name}-${at}`, name, at, width: project.width, height: project.height, project });
const contact = (o: { logoUrl?: string; screenshotUrl?: string; firstName?: string; businessName?: string }) => {
  const { logoUrl, screenshotUrl, ...c } = o;
  return thumbDataFromContact({ firstName: 'Priya', businessName: 'Nair Dental', ...c } as never, { ...(logoUrl ? { logoUrl } : {}), ...(screenshotUrl ? { screenshotUrl } : {}) });
};

describe('template metadata', () => {
  it('is kept by sanitizeProject and cleaned (tags lower-cased, deduped, capped; bad preview dropped)', () => {
    const p = asTemplate(base(), { category: '  Dental   offers ', tags: ['Offer', 'offer', ' Dental ', '', 'x'.repeat(40)], preview: 'javascript:alert(1)', animation: 'play-pulse' });
    const back = sanitizeProject(JSON.parse(JSON.stringify(p)))!;
    expect(back.template?.category).toBe('Dental offers');
    expect(back.template?.tags).toEqual(['offer', 'dental', 'x'.repeat(24)]);
    expect(back.template?.preview).toBeUndefined();
    expect(back.template?.animation).toBe('play-pulse');
  });
  it('accepts a real jpeg data preview and can be removed again', () => {
    const p = asTemplate(base(), { preview: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==' });
    expect(sanitizeProject(p)!.template?.preview).toMatch(/^data:image\/jpeg/);
    expect(withoutTemplate(p).template).toBeUndefined();
  });
  it('a design with no template details stays a plain design', () => { expect(sanitizeProject(base())!.template).toBeUndefined(); });
});

describe('finding templates', () => {
  const a = saved('Dental offer', 5, asTemplate(base(), { category: 'Dental', tags: ['offer'] }));
  const a2 = saved('Dental offer', 9, asTemplate(base(), { category: 'Dental', tags: ['offer', 'new'] }));
  const b = saved('Café menu', 7, asTemplate(base(), { category: 'Food', tags: ['restaurant'] }));
  const plain = saved('Just a design', 8, base());
  const list = customTemplates([a, a2, b, plain]);
  it('lists the newest version of each template only, and no plain designs', () => {
    expect(list.map((d) => `${d.name}@${d.at}`)).toEqual(['Dental offer@9', 'Café menu@7']);
  });
  it('lists categories once, sorted', () => { expect(customCategories(list)).toEqual(['Dental', 'Food']); });
  it('searches name, category and tags, ignoring case and accents, every word must match', () => {
    expect(filterCustomTemplates(list, { query: 'cafe' }).map((d) => d.name)).toEqual(['Café menu']);
    expect(filterCustomTemplates(list, { query: 'DENTAL new' }).map((d) => d.name)).toEqual(['Dental offer']);
    expect(filterCustomTemplates(list, { query: 'dental restaurant' })).toEqual([]);
    expect(filterCustomTemplates(list, { category: 'Food' }).map((d) => d.name)).toEqual(['Café menu']);
    expect(filterCustomTemplates(list, { category: 'All' })).toHaveLength(2);
  });
  it('gives a stable star id that survives a new version and matches the id format', () => {
    expect(templateKey('Dental offer')).toBe(templateKey('  dental OFFER '));
    expect(templateKey('Dental offer')).not.toBe(templateKey('Café menu'));
    expect(templateKey('日本語のテンプレート')).toMatch(/^[\w-]{1,60}$/);
  });
  it('reports the fields and the contact picture slots a template uses', () => {
    expect(fieldsUsed(base())).toEqual(['firstName', 'businessName']);
    expect(slotsUsed(base())).toEqual({ logo: true, screenshot: true });
  });
});

describe('a template for one contact', () => {
  const tpl = base();
  it('fills the fields, puts the contact\'s own logo and website picture in the slots, and leaves no token behind', () => {
    const r = templateForContact(tpl, contact({ logoUrl: 'https://nair.example/logo.png', screenshotUrl: 'https://nair.example/site.png' }), measure);
    const t = r.project.layers.find((l) => l.kind === 'text') as { text: string };
    expect(t.text).toBe('Hi Priya, a video for Nair Dental');
    const imgs = r.project.layers.filter((l) => l.kind === 'image') as Array<{ role: string; src: string; hidden: boolean }>;
    expect(imgs.find((i) => i.role === 'logo')!.src).toBe('https://nair.example/logo.png');
    expect(imgs.find((i) => i.role === 'screenshot')!.src).toBe('https://nair.example/site.png');
    expect(imgs.find((i) => i.role === 'subject')!.src).toBe('https://example.com/sender-presenter.png');
    expect(JSON.stringify(r.project)).not.toMatch(/\{\{/);
    expect(r.left).toEqual([]);
  });
  it('hides a slot the contact has nothing for, and never keeps the template\'s placeholder or another contact\'s picture', () => {
    const r = templateForContact(tpl, contact({}), measure);
    const imgs = r.project.layers.filter((l) => l.kind === 'image') as Array<{ role: string; hidden: boolean }>;
    expect(imgs.find((i) => i.role === 'logo')!.hidden).toBe(true);
    expect(imgs.find((i) => i.role === 'screenshot')!.hidden).toBe(true);
    expect(imgs.find((i) => i.role === 'subject')!.hidden).toBe(false);
    expect(r.left.sort()).toEqual(['logo', 'screenshot']);
  });
  it('two contacts from the same template never share a picture', () => {
    const a = templateForContact(tpl, contact({ logoUrl: 'https://a.example/logo.png' }), measure).project;
    const b = templateForContact(tpl, contact({ firstName: 'Sam', businessName: 'Sam Autos' }), measure).project;
    expect(JSON.stringify(b)).not.toContain('a.example');
    expect(JSON.stringify(a)).not.toContain('Sam');
  });
  it('a missing name drops its field instead of printing the token', () => {
    const r = templateForContact(tpl, contact({ firstName: '', businessName: '' }), measure);
    expect((r.project.layers.find((l) => l.kind === 'text') as { text: string }).text).not.toMatch(/\{|undefined|null/);
  });
  it('fits a very long business name into the box by making it smaller, and says so if even that is not enough', () => {
    const long = 'The International Association of Orthodontic and Dental Practitioners of Greater Metropolitan Area';
    const r = templateForContact(tpl, contact({ businessName: long }), measure);
    const before = (tpl.layers.find((l) => l.kind === 'text') as { fontSize: number }).fontSize;
    const after = (r.project.layers.find((l) => l.kind === 'text') as { fontSize: number }).fontSize;
    expect(after).toBeLessThan(before);
    const tiny = fitTextLayer({ ...(tpl.layers.find((l) => l.kind === 'text') as never), text: 'x '.repeat(400), h: 20 } as never, measure);
    expect(tiny.fits).toBe(false);
  });
});

describe('long words and languages without spaces', () => {
  const font = '40px Inter';
  it('breaks one over-wide word by characters instead of letting it run off', () => {
    const lines = wrapText('Supercalifragilisticexpialidocious', 200, font, measure);
    expect(lines.length).toBeGreaterThan(1);
    expect(lines.every((l) => measure(l, font) <= 200)).toBe(true);
    expect(lines.join('')).toBe('Supercalifragilisticexpialidocious');
  });
  it('wraps Japanese and Chinese text that has no spaces, without losing a character', () => {
    const jp = '歯科医院のためのパーソナライズされたビデオをご覧ください';
    const lines = wrapText(jp, 300, font, measure);
    expect(lines.length).toBeGreaterThan(1);
    expect(lines.every((l) => measure(l, font) <= 300)).toBe(true);
    expect(lines.join('')).toBe(jp);
  });
  it('keeps emoji and combining accents whole', () => {
    const parts = breakLongWord('👨‍👩‍👧‍👦👨‍👩‍👧‍👦👨‍👩‍👧‍👦', 45, font, measure);
    for (const p of parts) expect(p).toMatch(/^(?:👨‍👩‍👧‍👦)+$/u);
    expect(breakLongWord('e\u0301e\u0301e\u0301e\u0301', 25, font, measure).every((p) => /^(e\u0301)+$/.test(p))).toBe(true);
  });
  it('does not change how text that already fits is wrapped', () => {
    expect(wrapText('Hello there friend', 400, font, measure)).toEqual(['Hello there friend']);
    expect(wrapText('one two\nthree', 4000, font, measure)).toEqual(['one two', 'three']);
  });
});

describe('favorites follow the account', () => {
  it('takes the newer copy, and says when the account copy should be replaced', () => {
    expect(mergeFavorites({ ids: ['a'], at: 5 }, { ids: ['b'], at: 9 })).toEqual({ use: { ids: ['b'], at: 9 }, push: false });
    expect(mergeFavorites({ ids: ['a'], at: 9 }, { ids: ['b'], at: 5 })).toEqual({ use: { ids: ['a'], at: 9 }, push: true });
    expect(mergeFavorites({ ids: ['a'], at: 5 }, { ids: ['a'], at: 5 }).push).toBe(false);
  });
  it('first sign-in with local stars sends them; nothing local and nothing remote sends nothing', () => {
    expect(mergeFavorites({ ids: ['a'], at: 3 }, null).push).toBe(true);
    expect(mergeFavorites({ ids: [], at: 0 }, null).push).toBe(false);
  });
  it('an un-star made later on this device wins over an older account list', () => {
    expect(mergeFavorites({ ids: [], at: 20 }, { ids: ['a'], at: 10 })).toEqual({ use: { ids: [], at: 20 }, push: true });
  });
  it('reads only well-formed ids from the profile', () => {
    expect(readRemote({ unsafeMetadata: { thumbnailFavorites: { ids: ['ok-1', '<script>', 5, 'fine_2'], at: 7 } } })).toEqual({ ids: ['ok-1', 'fine_2'], at: 7 });
    expect(readRemote({ unsafeMetadata: {} })).toBeNull();
    expect(readRemote(null)).toBeNull();
  });
});
