// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { readDraft, writeDraft, defaultDraft } from '../personalizeDraft.js';

describe('draft round trip', () => {
  beforeEach(() => localStorage.clear());
  it('keeps the divider position and the approval; the view starts on After', () => {
    writeDraft({ ...defaultDraft(), view: 'before', splitPos: 30, approved: true, approvedSnapshot: 'abc' });
    const back = readDraft();
    expect(back).toMatchObject({ splitPos: 30, approved: true, approvedSnapshot: 'abc', view: 'after' });
  });
  it('remembers website photos and drops unsafe or oversized ones', () => {
    writeDraft({ ...defaultDraft(), brand: { logo: '', accent: '', palette: [], photos: [
      { url: 'https://a.com/1.jpg', kind: 'photo' },
      { url: 'http://a.com/2.jpg', kind: 'photo' },
      { url: `https://a.com/${'x'.repeat(700)}.jpg`, kind: 'photo' },
      { url: 5 },
    ] } });
    expect(readDraft().brand.photos).toEqual([{ url: 'https://a.com/1.jpg', kind: 'photo' }]);
  });
  it('ignores junk', () => {
    localStorage.setItem(Object.keys(localStorage)[0] || 'x', '');
    writeDraft({ ...defaultDraft(), splitPos: 999, approved: true, approvedSnapshot: 5 });
    const back = readDraft();
    expect(back.splitPos).toBe(95);
    expect(back.approved).toBe(false);
  });
});
