// Section visibility controls (VP-040) and conditional page content (VP-054).
import { describe, it, expect, afterEach } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import { createElement } from 'react';
import { withVisibility, hiddenWhen, showWhenField } from '../editor/visibility.jsx';
import { visibilityOf, sanitizeShowWhen, sanitizeShowWhenTree, filterHiddenSections, TOKEN_KEYS } from '../editor/visibilityRules.js';
import { PageContext } from '../editor/context.js';
import { editorConfig } from '../editor/config.jsx';
import { sanitizeEditorData, defaultConfig } from '../templates.js';

afterEach(cleanup);
const inPage = (ctx, node) => render(createElement(PageContext.Provider, { value: { page: {}, tokens: {}, handlers: {}, preview: false, ...ctx } }, node));
const comp = () => withVisibility({ Box: { fields: { text: { type: 'text' } }, render: ({ text }) => createElement('p', { 'data-box': '' }, text) } }).Box;

describe('rules', () => {
  it('turns the field values into a rule, and nothing into null', () => {
    expect(visibilityOf(undefined)).toBeNull();
    expect(visibilityOf({ mobile: true, personal: 'any' })).toBeNull();
    expect(visibilityOf({ mobile: false })).toEqual({ devices: ['tablet', 'desktop'] });
    expect(visibilityOf({ personal: 'yes' })).toEqual({ when: { key: 'personalLink', op: 'equals', value: 'true' } });
    expect(visibilityOf({ key: 'company', op: 'in', value: 'Acme, Globex' }).when).toEqual({ key: 'company', op: 'in', value: ['Acme', 'Globex'] });
    expect(visibilityOf({ after: '2026-12-24', before: '2027-01-02' }).when.all).toHaveLength(2);
  });
  it('bounds what is saved: unknown keys, unknown tests and bad dates are dropped', () => {
    expect(sanitizeShowWhen({ mobile: false, evil: '<script>', key: 'password', after: 'soon' })).toEqual({ mobile: false });
    expect(sanitizeShowWhen({ key: 'company', op: 'drop table', value: 'x'.repeat(500) })).toEqual({ key: 'company', op: 'equals', value: 'x'.repeat(120) });
    expect(sanitizeShowWhen({ personal: 'maybe' })).toBeNull();
    expect(sanitizeShowWhen('hide')).toBeNull();
    expect(TOKEN_KEYS).toContain('company'); expect(TOKEN_KEYS).not.toContain('now');
  });
  it('page save keeps a valid rule on a section (and inside one), and drops a bad one', () => {
    const cfg = defaultConfig('editable-leadiq', { title: 'T' });
    cfg.editor.content[0].props.showWhen = { desktop: false, junk: 1 };
    cfg.editor.content[1].props.showWhen = { key: 'nope', op: 'equals', value: 'x' };
    const saved = sanitizeEditorData(cfg.editor);
    expect(saved.content[0].props.showWhen).toEqual({ desktop: false });
    expect('showWhen' in saved.content[1].props).toBe(false);
  });
  it('the server-side half removes only the sections this visitor must not receive', () => {
    const data = { content: [
      { type: 'A', props: { id: 'a' } },
      { type: 'B', props: { id: 'b', showWhen: { personal: 'yes' } } },
      { type: 'C', props: { id: 'c', showWhen: { key: 'company', op: 'equals', value: 'Acme' } } },
      { type: 'D', props: { id: 'd', showWhen: { mobile: false } } },
      { type: 'E', props: { id: 'e', showWhen: { before: '2020-01-01' } } },
    ] };
    const ids = (d) => d.content.map((c) => c.props.id).join('');
    expect(ids(filterHiddenSections(data, { personalLink: false, tokens: {}, now: Date.parse('2026-06-01') }))).toBe('ad');       // device rule kept for CSS; no-personal hides B, C needs Acme, E ended
    expect(ids(filterHiddenSections(data, { personalLink: true, tokens: { company: 'Acme' }, now: Date.parse('2026-06-01') }))).toBe('abcd');
    expect(ids(filterHiddenSections(data, { personalLink: true, tokens: { company: 'Globex' }, now: Date.parse('2019-06-01') }))).toBe('abde');
    expect(data.content).toHaveLength(5);   // the input is not changed
  });
});

describe('render', () => {
  it('shows a section with no rule exactly as before', () => {
    const C = comp(); const { container } = inPage({}, createElement(C.render, { text: 'hi' }));
    expect(container.querySelector('[data-box]').textContent).toBe('hi');
    expect(container.querySelector('.pk-vis')).toBeNull();
  });
  it('device rules wrap the section in data-hide-* attributes (CSS hides it, nothing flashes in)', () => {
    const C = comp(); const { container } = inPage({}, createElement(C.render, { text: 'hi', showWhen: { mobile: false, tablet: false } }));
    const w = container.querySelector('.pk-vis');
    expect(w.getAttribute('data-hide-mobile')).toBe('1'); expect(w.getAttribute('data-hide-tablet')).toBe('1'); expect(w.hasAttribute('data-hide-desktop')).toBe(false);
    expect(w.querySelector('[data-box]')).not.toBeNull();
  });
  it('personal-link and personal-value rules decide at render time', () => {
    const C = comp();
    const onlyPersonal = { text: 'only for you', showWhen: { personal: 'yes' } };
    expect(inPage({ personalLink: false }, createElement(C.render, onlyPersonal)).container.querySelector('[data-box]')).toBeNull(); cleanup();
    expect(inPage({ personalLink: true }, createElement(C.render, onlyPersonal)).container.querySelector('[data-box]')).not.toBeNull(); cleanup();
    const acme = { text: 'for Acme', showWhen: { key: 'company', op: 'equals', value: 'acme' } };
    expect(inPage({ tokens: { company: 'ACME' } }, createElement(C.render, acme)).container.querySelector('[data-box]')).not.toBeNull(); cleanup();
    expect(inPage({ tokens: { company: 'Other' } }, createElement(C.render, acme)).container.querySelector('[data-box]')).toBeNull();
  });
  it('in the editor a hidden section is still drawn, with a badge that says when it is hidden', () => {
    const C = comp(); const { container } = inPage({ preview: true }, createElement(C.render, { text: 'hi', showWhen: { personal: 'no', mobile: false } }));
    expect(container.querySelector('[data-box]')).not.toBeNull();
    expect(container.querySelector('.pk-vis-badge').textContent).toMatch(/Hidden when viewed on a phone or it is a personal link/);
    expect(hiddenWhen({ after: '2026-12-24T09:00:00Z' })).toBe('Hidden when before 2026-12-24 09:00');
  });
});

describe('editor config', () => {
  it('every component offers the visibility field, once, and still renders', () => {
    const names = Object.keys(editorConfig.components);
    expect(names.length).toBeGreaterThan(30);
    for (const n of names) {
      expect(editorConfig.components[n].fields.showWhen, n).toBeTruthy();
      expect(editorConfig.components[n].render.__vis, n).toBe(true);
    }
    expect(showWhenField().objectFields.personal.options).toHaveLength(3);
  });
  it('sanitizeShowWhenTree leaves components without a rule untouched', () => {
    const list = [{ type: 'X', props: { id: 'x', text: 'a' } }];
    expect(sanitizeShowWhenTree(list)).toEqual(list);
  });
});

describe('leaf module', () => {
  it('the save-path bounds use the same rule names as the engine', async () => {
    const bounds = await import('../editor/showWhenBounds.js');
    const rules = await import('../editor/visibilityRules.js');
    const { RULE_KEYS, RULE_OPS, DEVICES } = await import('../enhance/variants.js');
    expect(bounds.TOKEN_KEYS).toEqual(rules.TOKEN_KEYS);
    expect(RULE_KEYS.length).toBeGreaterThan(5); expect(RULE_OPS).toContain('contains'); expect(DEVICES).toEqual(['mobile', 'tablet', 'desktop']);
  });
});
