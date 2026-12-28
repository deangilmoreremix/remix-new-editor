// @vitest-environment node
// What a public page (/p, /watch, /v) may frame. Its author chooses the calendar, and its visitor may be signed in to SmartVideo.
import { readFileSync } from 'node:fs';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import pageMeta from '../../netlify/edge-functions/page-meta.js';
import watchEmbed from '../../netlify/edge-functions/watch-embed.js';
import { EMBED_ORIGINS } from '../lib/landingPages/enhance/embedProviders.js';
import { isCalendarUrl } from '../lib/landingPages/calendarHosts.js';
import { calendarEmbedUrl } from '../lib/outreach/draft.js';

const SITE_POLICY = /Content-Security-Policy = "([^"]+)"/.exec(readFileSync('netlify.toml', 'utf8'))[1];
const next = async () => new Response('<html><head><title>x</title></head></html>', {
  headers: { 'content-type': 'text/html', 'content-security-policy': SITE_POLICY, 'x-frame-options': 'SAMEORIGIN' },
});
const directive = (policy, name) => policy.split(';').map((d) => d.trim()).filter((d) => d.startsWith(`${name} `));
/** Whether a frame-src list lets `url` in, by the rules of CSP host sources. */
const allows = (list, url) => list.split(' ').slice(1).some((source) => {
  const { origin, hostname } = new URL(url);
  return source.startsWith('https://*.') ? hostname.endsWith(source.slice('https://*'.length)) : source === origin;
});

beforeEach(() => { vi.stubGlobal('Netlify', { env: { get: () => '' } }); });
afterEach(() => vi.unstubAllGlobals());

const PAGES = [
  [pageMeta, '/p/abcdefgh', false], [pageMeta, '/p/abcdefgh?embed=1', true], [pageMeta, '/p/x', false], [pageMeta, '/p/x?embed=1', true],
  [watchEmbed, '/watch/abcdefgh', true], [watchEmbed, '/v/acme/intro?embed=1', true],
];

describe.each(PAGES)('%o %s', (edge, path, anywhere) => {
  const policyOf = async () => (await edge(new Request(`https://smartvid.app${path}`), { next })).headers.get('content-security-policy');

  it('frames calendars and video players, and neither the editor nor any other site', async () => {
    const [frames, ...more] = directive(await policyOf(), 'frame-src');
    expect(more).toEqual([]);
    expect(frames).toContain("'self'");
    for (const url of ['https://calendly.com/dean/intro', 'https://team.calendly.com/x', 'https://cal.com/dean', 'https://app.cal.com/dean',
      'https://meetings-eu1.hubspot.com/dean', 'https://calendar.google.com/calendar/appointments/x', ...Object.values(EMBED_ORIGINS)]) {
      expect(allows(frames, url), url).toBe(true);
    }
    for (const url of ['https://evil.example/', 'https://calendly.com.evil.example/', ...SITE_POLICY.match(/https:\/\/\S+app\.beam\.cloud/g)]) {
      expect(allows(frames, url), url).toBe(false);
    }
  });

  it('keeps who may frame the page itself', async () => {
    const policy = await policyOf();
    expect(directive(policy, 'frame-ancestors')).toEqual(anywhere ? ['frame-ancestors *'] : directive(SITE_POLICY, 'frame-ancestors'));
  });
});

it('every calendar that the player page embeds is one of them', () => {
  for (const url of ['https://calendly.com/a', 'https://cal.com/a', 'https://calendar.google.com/calendar/appointments/a', 'https://meetings.hubspot.com/a',
    'https://savvycal.com/a', 'https://tidycal.com/a']) expect(isCalendarUrl(calendarEmbedUrl(url)), url).toBe(true);
});
