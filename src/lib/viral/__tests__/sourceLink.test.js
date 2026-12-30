// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { sourceLink } from '../sourceLink.js';

const render = (url) => Object.assign(document.createElement('div'), { innerHTML: sourceLink(url) }).querySelector('a');

// The address comes from the public feed, so it must not be able to leave its attribute.
describe('the card Source link', () => {
  it('cannot add attributes of its own', () => {
    const a = render('https://x.test/" onmouseover="alert(1)');
    expect(a.getAttributeNames().sort()).toEqual(['class', 'href', 'rel', 'target', 'title']);
  });
  it('links only to web pages', () => {
    expect(sourceLink('javascript:alert(1)')).toBe('');
    expect(sourceLink('')).toBe('');
    expect(render('https://x.test/a?b=1&c=2').getAttribute('href')).toBe('https://x.test/a?b=1&c=2');
  });
});
