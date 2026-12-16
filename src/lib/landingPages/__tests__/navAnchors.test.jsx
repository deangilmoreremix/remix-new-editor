// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { NavBar } from '../editor/components.jsx';

describe('generated section menu', () => {
  it('links to the sections on the page and still ignores unsafe addresses', () => {
    const html = renderToStaticMarkup(<NavBar brand="Pipe Pros" links={[{ label: 'Services', url: '#services' }, { label: 'Bad', url: 'javascript:alert(1)' }, { label: 'Site', url: 'https://example.com' }]} />);
    expect(html).toMatch(/<a href="#services">Services<\/a>/);
    expect(html).not.toMatch(/javascript:/);
    expect(html).toMatch(/<span>Bad<\/span>/);
    expect(html).toMatch(/href="https:\/\/example\.com/);
  });
});
