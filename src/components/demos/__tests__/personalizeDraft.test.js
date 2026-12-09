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
  it('ignores junk', () => {
    localStorage.setItem(Object.keys(localStorage)[0] || 'x', '');
    writeDraft({ ...defaultDraft(), splitPos: 999, approved: true, approvedSnapshot: 5 });
    const back = readDraft();
    expect(back.splitPos).toBe(95);
    expect(back.approved).toBe(false);
  });
});
