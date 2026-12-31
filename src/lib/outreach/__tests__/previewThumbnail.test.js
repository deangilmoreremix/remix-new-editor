// The social preview picture of a personal link: used only when it is a valid https address on a trusted host, escaped, and the page's own picture otherwise.
import { describe, it, expect } from 'vitest';
import { thumbnailOf, trustedThumbnail, trustedImageHosts, withPreviewImage, esc } from '../../../../netlify/edge-functions/lib/previewThumb.js';
import watchEmbed from '../../../../netlify/edge-functions/watch-embed.js';
import { previewFacts } from '../../../../netlify/edge-functions/page-meta.js';

const STORAGE = 'https://proj.example/storage/v1/object/public/uploads/ann-still.jpg';
const hosts = trustedImageHosts({ supabaseUrl: 'https://proj.example', origin: 'https://site.example' });
const HTML = '<!doctype html><html><head><title>Smart Video</title>\n<meta property="og:image" content="/thumbnails/heroes/image.webp" />\n<meta name="twitter:image" content="/thumbnails/heroes/image.webp">\n<meta name="twitter:card" content="summary">\n</head><body>x</body></html>';

describe('trustedThumbnail', () => {
  it('accepts https from the project storage public bucket and from this site', () => {
    expect(trustedThumbnail(STORAGE, hosts)).toBe(STORAGE);
    expect(trustedThumbnail('https://site.example/thumbnails/a.webp', hosts)).toBe('https://site.example/thumbnails/a.webp');
  });
  it('refuses other hosts, a non-public storage path, http, a GIF, credentials, secrets, over-long and non-string values', () => {
    for (const bad of [
      'https://evil.example/a.jpg', 'https://proj.example/private/a.jpg', 'https://proj.example.evil.example/storage/v1/object/public/a.jpg',
      STORAGE.replace('https', 'http'), STORAGE.replace('.jpg', '.gif'), 'https://user:pw@proj.example/storage/v1/object/public/a.jpg',
      `${STORAGE}?token=abc`, `${STORAGE}?%74oken=abc`, `${STORAGE}#key=abc`, `${STORAGE}?${'a'.repeat(2100)}`,
      'javascript:alert(1)', 'data:image/png;base64,AAAA', '//proj.example/storage/v1/object/public/a.jpg', `${STORAGE}"><script>x</script>`, '', null, undefined, 42,
    ]) expect(trustedThumbnail(bad, hosts)).toBe('');
  });
  it('trusts nothing when no host is known', () => {
    expect(trustedThumbnail(STORAGE, trustedImageHosts({}))).toBe('');
  });
  it('thumbnailOf keeps its plain rules (any https host, used before the host check)', () => {
    expect(thumbnailOf('https://cdn.example/a.jpg')).toBe('https://cdn.example/a.jpg');
    expect(thumbnailOf('http://cdn.example/a.jpg')).toBe('');
  });
});

describe('withPreviewImage escapes and replaces', () => {
  it('replaces the generic og/twitter picture and card, once each', () => {
    const out = withPreviewImage(HTML, STORAGE);
    expect(out.match(/og:image/g)).toHaveLength(1);
    expect(out.match(/twitter:image/g)).toHaveLength(1);
    expect(out.match(/twitter:card/g)).toHaveLength(1);
    expect(out).toContain(`<meta property="og:image" content="${STORAGE}">`);
    expect(out).toContain(`<meta name="twitter:image" content="${STORAGE}">`);
    expect(out).toContain('content="summary_large_image"');
    expect(out).not.toContain('heroes/image.webp');
    expect(out).toContain('<title>Smart Video</title>');
  });
  it('escapes ampersands in the address and never lets quotes or tags through', () => {
    const out = withPreviewImage(HTML, 'https://proj.example/storage/v1/object/public/a.jpg?w=1&h=2');
    expect(out).toContain('a.jpg?w=1&amp;h=2');
    expect(withPreviewImage(HTML, 'https://proj.example/a.jpg"><script>alert(1)</script>')).toBe(HTML);
    expect(esc(`<img src="x" onerror='y'>&`)).toBe('&lt;img src=&quot;x&quot; onerror=&#39;y&#39;&gt;&amp;');
  });
  it('returns the page unchanged for an invalid picture or a page with no head', () => {
    expect(withPreviewImage(HTML, 'http://proj.example/a.jpg')).toBe(HTML);
    expect(withPreviewImage('<p>no head</p>', STORAGE)).toBe('<p>no head</p>');
  });
});

describe('/watch/ edge function', () => {
  const run = async (path, { html = HTML, type = 'text/html; charset=utf-8' } = {}) => {
    const request = new Request(`https://site.example${path}`);
    const context = { next: async () => new Response(html, { status: 200, headers: { 'content-type': type, 'x-frame-options': 'SAMEORIGIN' } }) };
    return watchEmbed(request, context);
  };
  it('a personal link with a trusted thumb shows that picture, privately cached', async () => {
    // The site's own host is trusted, so this needs no storage env.
    const res = await run(`/watch/vid12345?c=ann12345&firstName=Ann&thumb=${encodeURIComponent('https://site.example/t/ann.jpg')}`);
    const body = await res.text();
    expect(body).toContain('<meta property="og:image" content="https://site.example/t/ann.jpg">');
    expect(body).toContain('<meta name="twitter:image" content="https://site.example/t/ann.jpg">');
    expect(body).not.toContain('Ann');   // no prospect value is written into the page
    expect(res.headers.get('cache-control')).toBe('private, no-store');
    expect(res.headers.get('x-frame-options')).toBeNull();
  });
  it('falls back to today\u2019s tags for an untrusted, http, GIF or script-carrying thumb', async () => {
    for (const t of ['https://evil.example/a.jpg', 'http://site.example/a.jpg', 'https://site.example/a.gif', 'https://site.example/a.jpg"><script>alert(1)</script>', 'javascript:alert(1)']) {
      const body = await (await run(`/watch/vid12345?c=ann12345&thumb=${encodeURIComponent(t)}`)).text();
      expect(body).toBe(HTML);
    }
  });
  it('a link with no thumb, a thumb on /v/, or a non-HTML answer is untouched', async () => {
    expect(await (await run('/watch/vid12345?c=ann12345')).text()).toBe(HTML);
    expect(await (await run(`/v/biz/slug?thumb=${encodeURIComponent('https://site.example/a.jpg')}`)).text()).toBe(HTML);
    expect(await (await run(`/watch/vid12345?thumb=${encodeURIComponent('https://site.example/a.jpg')}`, { html: '{"a":1}', type: 'application/json' })).text()).toBe('{"a":1}');
  });
});

describe('/p/ preview picture', () => {
  const page = { title: 'Hello', poster_url: 'https://site.example/poster.jpg', config: {} };
  it('a personal link uses the contact\u2019s picture; any other link keeps the page picture', () => {
    expect(previewFacts(page, { personal: true, personalImage: STORAGE }).image).toBe(STORAGE);
    expect(previewFacts(page, { personal: true, personalImage: '' }).image).toBe('https://site.example/poster.jpg');
    expect(previewFacts(page, { personal: false, personalImage: STORAGE }).image).toBe('https://site.example/poster.jpg');
  });
});
