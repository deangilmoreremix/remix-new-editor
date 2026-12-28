// The booking calendar of the Video Outreach block: its author chooses the address, so only known booking sites are framed.
import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { OutreachActions } from '../editor/components.jsx';
import { sanitizeConfig } from '../templates.js';

const GOOD = 'https://calendly.com/dean/intro';
const BAD = ['https://evil.example/', 'https://calendly.com.evil.example/x', 'https://smartchat-remix-9a261f4-latest-5199.app.beam.cloud/_gate/exchange',
  'http://calendly.com/dean', 'javascript:alert(1)', { toString: () => 'https://evil.example/' }, 7, null];

describe('the calendar of the Video Outreach block', () => {
  it('is framed only from a booking site', () => {
    const drawn = (calendarUrl) => renderToStaticMarkup(<OutreachActions ctaLabel="Book" ctaUrl="https://example.com/book" calendarUrl={calendarUrl} />);
    expect(drawn(GOOD)).toContain(`<iframe src="${GOOD}"`);
    for (const url of BAD) {
      expect(drawn(url), String(url)).not.toContain('<iframe');
      expect(drawn(url)).toContain('href="https://example.com/book"'); // the button still works as a link
    }
  });

  it('is kept in a saved page only from a booking site, nested blocks and zones included', () => {
    const block = (calendarUrl) => ({ type: 'OutreachActions', props: { id: 'a', calendarUrl, ctaLabel: 'Book' } });
    const saved = (calendarUrl) => sanitizeConfig({
      editor: { content: [block(calendarUrl), { type: 'Row', props: { id: 'r', items: [block(calendarUrl)] } }], root: {}, zones: { 'r:x': [block(calendarUrl)] } },
    }).editor;
    const urls = ({ content, zones }) => [content[0], content[1].props.items[0], zones['r:x'][0]].map((b) => b.props.calendarUrl);
    expect(urls(saved(GOOD))).toEqual([GOOD, GOOD, GOOD]);
    for (const url of BAD) expect(urls(saved(url)), String(url)).toEqual(['', '', '']);
  });
});
