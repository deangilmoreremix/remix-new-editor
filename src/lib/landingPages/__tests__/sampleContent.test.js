import { describe, it, expect } from 'vitest';
import { sampleSections } from '../sampleContent.js';
import { EDITABLE_TEMPLATES } from '../editor/designs.js';

const clone = (x) => JSON.parse(JSON.stringify(x));
const designs = EDITABLE_TEMPLATES.filter((t) => t.designClass);

describe('sample-content guard', () => {
  it.each(designs.map((t) => [t.name, t]))('%s: an untouched page lists its sample sections', (_n, t) => {
    const left = sampleSections(t.editorData, t.editorData, t.sampleTypes || []);
    expect(left.length, 'every design ships some sample proof').toBeGreaterThan(0);
  });
  it('editing a section removes it from the list', () => {
    const t = EDITABLE_TEMPLATES.find((x) => x.id === 'editable-lead');
    const before = sampleSections(t.editorData, t.editorData);
    const data = clone(t.editorData);
    // the quote card may live inside any slot container (Grid or a design's own grid)
    const find = (items, type) => { for (const c of items) { if (c.type === type) return c; for (const v of Object.values(c.props || {})) { if (Array.isArray(v) && v.length && v.every((x) => x && x.type && x.props)) { const f = find(v, type); if (f) return f; } } } return null; };
    const quote = find(data.content, 'QuoteCard');
    quote.props.quotes[0].text = 'A real customer said this.';
    const after = sampleSections(data, t.editorData);
    expect(after.length).toBe(before.length - 1);
    expect(after.some((x) => x.id === quote.props.id)).toBe(false);
  });
  it('icon benefit strips and plain text sections are not treated as proof', () => {
    const data = { root: { props: {} }, zones: {}, content: [{ type: 'Strip', props: { id: 's', kind: 'benefits', items: [] } }, { type: 'TextBlock', props: { id: 't', title: 'x' } }, { type: 'Strip', props: { id: 'l', kind: 'logos', items: [{ title: 'Acme' }] } }] };
    expect(sampleSections(data, data).map((x) => x.id)).toEqual(['l']);
  });
  describe('after a trip through the database, which re-orders object keys', () => {
    // What jsonb does: keys come back shortest first, then alphabetical. Reversed order is the opposite extreme.
    const jsonbOrder = (a, b) => a.length - b.length || (a < b ? -1 : 1);
    const reorder = (v, cmp) => (Array.isArray(v) ? v.map((x) => reorder(x, cmp)) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort(cmp).map((k) => [k, reorder(v[k], cmp)])) : v);
    const orders = { 'jsonb order': jsonbOrder, 'reversed': (a, b) => (a < b ? 1 : -1) };
    const ids = (list) => list.map((x) => x.id).sort();
    const starter = EDITABLE_TEMPLATES.find((t) => t.id === 'editable-starter');

    it.each(Object.entries(orders))('the starter design still lists its logos strip and quote card (%s)', (_n, cmp) => {
      const stored = reorder(clone(starter.editorData), cmp);
      expect(JSON.stringify(stored)).not.toBe(JSON.stringify(starter.editorData)); // the order really did change
      expect(ids(sampleSections(stored, starter.editorData, starter.sampleTypes || []))).toEqual(['quote-starter', 'strip-starter']);
    });
    it.each(designs.map((t) => [t.name, t]))('%s: an untouched page lists the same sections when re-ordered', (_n, t) => {
      const want = ids(sampleSections(t.editorData, t.editorData, t.sampleTypes || []));
      Object.values(orders).forEach((cmp) => {
        expect(ids(sampleSections(reorder(clone(t.editorData), cmp), t.editorData, t.sampleTypes || []))).toEqual(want);
      });
    });
    it('an undefined-valued prop counts as absent (as plain JSON would have it), a null one does not', () => {
      const withUndefined = clone(starter.editorData);
      withUndefined.content.find((c) => c.type === 'Strip').props.extra = undefined;
      expect(ids(sampleSections(withUndefined, starter.editorData, starter.sampleTypes || []))).toEqual(['quote-starter', 'strip-starter']);
      const withNull = clone(starter.editorData);
      withNull.content.find((c) => c.type === 'Strip').props.extra = null;
      expect(ids(sampleSections(withNull, starter.editorData, starter.sampleTypes || []))).toEqual(['quote-starter']);
    });
    it('a section the user really edited is still not flagged', () => {
      const stored = reorder(clone(starter.editorData), jsonbOrder);
      const strip = stored.content.find((c) => c.type === 'Strip');
      strip.props.items[0].title = 'My real customer';
      expect(ids(sampleSections(stored, starter.editorData, starter.sampleTypes || []))).toEqual(['quote-starter']);
    });
  });
  it('a section added by the user is never flagged, and nothing is flagged without a template', () => {
    const t = designs[0];
    const data = clone(t.editorData);
    data.content.push({ type: 'QuoteCard', props: { id: 'mine', quotes: [{ text: 'mine' }] } });
    expect(sampleSections(data, t.editorData, t.sampleTypes || []).some((x) => x.id === 'mine')).toBe(false);
    expect(sampleSections(data, null)).toEqual([]);
    expect(sampleSections(null, t.editorData)).toEqual([]);
  });
});
