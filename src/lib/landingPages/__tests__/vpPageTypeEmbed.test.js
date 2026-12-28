// @vitest-environment jsdom
// VP-081..083 page type filter, VP-110 responsive embed controls.
import { describe, it, expect, vi } from 'vitest';
import { TEMPLATES } from '../templates.js';
import { DESIGN_CATEGORIES } from '../enhance/sales.js';
import { groupByPageType, pageTypeFilter } from '../../../components/landingPages/pageTypeFilter.js';
import { embedPanel } from '../../../components/landingPages/embedPanel.js';
import { embedSnippet, normalizeEmbed, embedHeight, EMBED_ASPECTS } from '../embed.js';

const editable = TEMPLATES.filter((t) => t.editable);
const change = (n, v) => { n.value = v; n.dispatchEvent(new Event('change', { bubbles: true })); };

describe('page type filter (VP-081, 082, 083)', () => {
  it('sorts every editable design into a page type, and the three named types all have designs', () => {
    const { counts } = groupByPageType(editable);
    expect(Object.values(counts).reduce((a, b) => a + b, 0)).toBe(editable.length);
    ['vsl', 'demo', 'proposal'].forEach((k) => expect(counts[k], `${k} has no design`).toBeGreaterThan(0));
    expect(DESIGN_CATEGORIES.map((c) => c.id)).toEqual(expect.arrayContaining(['vsl', 'demo', 'proposal']));
  });
  it('filters the list to one type, keeps the design in use, and "all" shows everything', () => {
    const { list: vsl } = groupByPageType(editable, 'vsl');
    expect(vsl.length).toBeGreaterThan(0); expect(vsl.length).toBeLessThan(editable.length);
    const other = editable.find((t) => !vsl.some((v) => v.id === t.id));
    expect(groupByPageType(editable, 'vsl', other.id).list.some((t) => t.id === other.id)).toBe(true);
    expect(groupByPageType(editable, 'all').list).toHaveLength(editable.length);
  });
  it('the select re-fills the design list and keeps the chosen design selected', () => {
    const designSelect = document.createElement('select');
    const current = editable[0].id;
    const wrap = pageTypeFilter({ templates: editable, designSelect, getCurrent: () => current });
    document.body.replaceChildren(wrap, designSelect);
    expect(designSelect.options.length).toBe(editable.length);
    const sel = wrap.querySelector('select');
    expect([...sel.options].map((o) => o.value)[0]).toBe('all');
    change(sel, 'proposal');
    const ids = [...designSelect.options].map((o) => o.value);
    expect(ids.length).toBeLessThan(editable.length);
    expect(ids).toContain(current);
    expect(designSelect.value).toBe(current);
    expect(wrap.querySelector('[data-vp-tip="pageTypeFilter"]')).toBeTruthy();
  });
});

describe('embed controls (VP-110)', () => {
  it('responsive: fills its container up to the width and keeps the shape', () => {
    const s = embedSnippet('abcd1234', { layout: 'responsive', aspect: '4:3', width: 800 }, 'https://smartvid.app');
    expect(s).toContain('src="https://smartvid.app/p/abcd1234?embed=1"');
    expect(s).toContain('width:100%;max-width:800px;aspect-ratio:4/3;height:auto');
    expect(s).toContain('width="800" height="600"');
    expect(s).toContain('loading="lazy"'); expect(s).toContain('allowfullscreen'); expect(s).toContain('title="Video"');
  });
  it('fixed: exactly the width and height, no max-width rule', () => {
    const s = embedSnippet('abcd1234', { layout: 'fixed', aspect: '9:16', width: 360 }, 'https://x.test');
    expect(s).toContain('width="360" height="640"'); expect(s).toContain('style="border:0"');
  });
  it('clamps sizes, falls back on unknown values and escapes the title', () => {
    expect(normalizeEmbed({ width: 99999 }).width).toBe(2000);
    expect(normalizeEmbed({ width: 5 }).width).toBe(200);
    expect(normalizeEmbed({ width: 'abc', aspect: 'nope', layout: 'weird' })).toMatchObject({ width: 960, aspect: '16:9', layout: 'responsive' });
    const s = embedSnippet('abcd1234', { title: '"><script>alert(1)</script>' }, 'https://x.test');
    expect(s).not.toContain('<script>'); expect(s).toContain('&quot;&gt;&lt;script&gt;');
    expect(embedHeight(960, '16/9')).toBe(540);
    expect(EMBED_ASPECTS.length).toBeGreaterThanOrEqual(4);
  });
  it('the panel shows the code, updates it from the controls and copies exactly what is shown', () => {
    const copy = vi.fn();
    const p = embedPanel({ getId: () => 'abcd1234', copy, origin: 'https://x.test' });
    document.body.replaceChildren(p);
    const code = p.querySelector('textarea');
    expect(code.value).toContain('max-width:960px');
    const [layout, aspect, , title] = p.querySelectorAll('select, input');
    change(layout, 'fixed'); change(aspect, '1:1'); change(title, 'Our demo');
    expect(code.value).toContain('width="960" height="960"'); expect(code.value).toContain('title="Our demo"');
    [...p.querySelectorAll('button')].find((b) => b.textContent === 'Copy embed code').click();
    expect(copy).toHaveBeenCalledWith(code.value, 'Embed code');
    expect(p.textContent).toContain('scroll sideways');
    expect(p.querySelector('[data-vp-tip="embedControls"]')).toBeTruthy();
  });
});
