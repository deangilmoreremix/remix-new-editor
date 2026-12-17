import { describe, expect, it } from 'vitest';
import { designerContextFor, personalizationFromTokens } from '../thumbContext.js';
import { rememberThumbProject, thumbHistory } from '../../../components/thumbnail-free/thumbProjects.js';

const mem = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }; };

describe('personalizationFromTokens', () => {
  it('maps the contact tokens and leaves out everything the contact does not have', () => {
    const p = personalizationFromTokens({ firstname: 'Priya', lastname: 'Nair', company: 'Nair Dental', website: 'nairdental.com', city: 'Austin', offer: '$99 exam', cta: 'Book a call', accent: '#33aa66', companylogo: 'https://cdn.test/logo.png', custom2: 'VIP' });
    expect(p).toMatchObject({ firstName: 'Priya', lastName: 'Nair', fullName: 'Priya Nair', businessName: 'Nair Dental', website: 'nairdental.com', location: 'Austin', offer: '$99 exam', cta: 'Book a call', brandColor: '#33aa66', logoUrl: 'https://cdn.test/logo.png', custom: { custom2: 'VIP' } });
    expect(Object.keys(personalizationFromTokens({}))).toEqual([]);
    expect(personalizationFromTokens({ firstname: 'Priya' })).toEqual({ firstName: 'Priya' });
  });
  it('drops unsafe values: a non-https logo, a bad colour, and the contact\'s own cover picture is never used', () => {
    const p = personalizationFromTokens({ companylogo: 'javascript:alert(1)', accent: 'red', image: 'https://cdn.test/priya-cover.png' });
    expect(p).toEqual({});
    expect(personalizationFromTokens({ companylogo: 'http://x/logo.png' })).toEqual({});
  });
});

describe('designerContextFor', () => {
  it('hands over the page video, title, contact data and where the result goes', () => {
    const c = designerContextFor({ page: { id: 'pg1', video_url: 'https://cdn.test/v.mp4', title: 'A video for you' }, tokens: { firstname: 'Priya' }, field: 'props.slotImage', want: 'gif', contactId: 'c1' });
    expect(c).toMatchObject({ source: 'video-pages', videoUrl: 'https://cdn.test/v.mp4', headline: 'A video for you', want: 'gif', pageId: 'pg1', field: 'propsslotImage'.replace('propsslotImage', 'props.slotImage'), contactId: 'c1' });
    expect(c.personalization).toEqual({ firstName: 'Priya' });
  });
  it('a page with no https video or contact still opens', () => {
    const c = designerContextFor({ page: { video_url: 'http://x/v.mp4' } });
    expect(c.videoUrl).toBe('');
    expect(c.want).toBe('still');
    expect(c.personalization).toEqual({});
  });
});

describe('thumbHistory', () => {
  it('lists this page\'s earlier thumbnails newest first, for the right field only', () => {
    const st = mem();
    const proj = { layers: [] };
    rememberThumbProject('https://cdn.test/a.png', proj, st, { page: 'p1', field: 'slotImage' });
    rememberThumbProject('https://cdn.test/b.png', proj, st, { page: 'p2', field: 'slotImage' });
    rememberThumbProject('https://cdn.test/c.png', proj, st, { page: 'p1', field: 'viewerCover' });
    rememberThumbProject('https://cdn.test/d.png', proj, st, { page: 'p1', field: 'slotImage' });
    expect(thumbHistory('p1', { storage: st }).map((e) => e.url)).toEqual(['https://cdn.test/d.png', 'https://cdn.test/c.png', 'https://cdn.test/a.png']);
    expect(thumbHistory('p1', { field: 'slotImage', storage: st }).map((e) => e.url)).toEqual(['https://cdn.test/d.png', 'https://cdn.test/a.png']);
    expect(thumbHistory('', { storage: st })).toEqual([]);
    expect(thumbHistory('nope', { storage: st })).toEqual([]);
  });
  it('a thumbnail made without a page is not listed for any page', () => {
    const st = mem();
    rememberThumbProject('https://cdn.test/x.png', { layers: [] }, st);
    expect(thumbHistory('p1', { storage: st })).toEqual([]);
  });
});
