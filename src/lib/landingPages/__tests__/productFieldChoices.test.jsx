// @vitest-environment jsdom
// Owner chooses which product/service details appear (VP-017/018/050/051): image, price, description, link. Default all on; nothing invented.
import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import { ProfileCards } from '../editor/profileBlocks.jsx';
import { PageContext } from '../editor/context.js';
import { sanitizeProfileBlockProps } from '../enhance/profileBlocks.js';
import { applyVariantToPuck } from '../enhance/variants.js';

const items = [{ title: 'Deep clean', text: 'Top to bottom', meta: '$120', image: 'https://img.test/a.png', imageAlt: 'a', url: 'https://shop.test/x', linkLabel: 'Book' }];
const wrap = (props) => render(<PageContext.Provider value={{ page: {}, tokens: {}, handlers: {}, preview: true, getStyle: () => null, getTray: () => [] }}><ProfileCards role="services" title="Ours" items={items} {...props} /></PageContext.Provider>);

describe('ProfileCards field choices', () => {
  it('shows everything by default (existing pages unchanged)', () => {
    const { container } = wrap({});
    expect(container.textContent).toContain('$120'); expect(container.textContent).toContain('Top to bottom');
    expect(container.querySelector('img')).toBeTruthy(); expect(container.querySelector('a[href="https://shop.test/x"]')).toBeTruthy();
  });
  it('hides each detail when switched off, keeping the others', () => {
    const { container } = wrap({ showPrice: 'no', showImage: 'no', showDescription: 'no', showLink: 'no' });
    expect(container.textContent).not.toContain('$120'); expect(container.textContent).not.toContain('Top to bottom');
    expect(container.querySelector('img')).toBeNull(); expect(container.querySelector('a')).toBeNull();
    expect(container.textContent).toContain('Deep clean');
  });
  it('price only off leaves the rest', () => {
    const { container } = wrap({ showPrice: 'no' });
    expect(container.textContent).not.toContain('$120'); expect(container.textContent).toContain('Top to bottom'); expect(container.querySelector('img')).toBeTruthy();
  });
});

describe('sanitizer and variants', () => {
  it('keeps only switched-off choices and drops junk', () => {
    const p = sanitizeProfileBlockProps('ProfileCards', { id: 'a', role: 'products', items, showPrice: 'no', showImage: false, showLink: 'yes', showDescription: 'maybe' });
    expect(p.showPrice).toBe('no'); expect(p.showImage).toBe('no'); expect(p.showLink).toBeUndefined(); expect(p.showDescription).toBeUndefined();
    expect(sanitizeProfileBlockProps('ProfileCards', { id: 'a', items }).showPrice).toBeUndefined();
  });
  it('a prospect variant writes no price into a section with price switched off', () => {
    const puck = { root: { props: {} }, content: [{ type: 'ProfileCards', props: { id: 'p', role: 'products', showPrice: 'no', items: [] } }] };
    const r = applyVariantToPuck(puck, { products: [{ name: 'Pizza', description: 'Hot', price: '$9', url: 'https://s.test/p' }] }, { now: 1 });
    const it = r.data.content[0].props.items[0];
    expect(it.meta).toBeUndefined(); expect(it.text).toBe('Hot'); expect(it.url).toBe('https://s.test/p');
    const on = applyVariantToPuck({ ...puck, content: [{ type: 'ProfileCards', props: { id: 'p', role: 'products', items: [] } }] }, { products: [{ name: 'Pizza', price: '$9' }] }, { now: 1 });
    expect(on.data.content[0].props.items[0].meta).toBe('$9');
  });
});
