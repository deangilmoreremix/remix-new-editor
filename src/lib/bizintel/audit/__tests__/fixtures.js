export const GOOD = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Austin Roof Repair and Replacement | Smith Roofing</title>
<meta name="description" content="Smith Roofing repairs and replaces roofs across Austin. Free written estimates, same-week appointments and a ten year workmanship warranty."><meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="canonical" href="https://site.test/"><meta property="og:title" content="Smith Roofing"><meta property="og:description" content="Roofs"><meta property="og:image" content="https://site.test/og.png"><meta name="twitter:card" content="summary">
<script type="application/ld+json">{"@context":"https://schema.org","@type":"LocalBusiness","name":"Smith Roofing"}</script></head>
<body><header><nav><a href="/">Home</a><a href="/services">Services</a><a href="/contact">Contact</a></nav></header><main><h1>Roof repair in Austin</h1>
<p>${'Smith Roofing repairs leaking roofs and replaces worn shingles for homeowners across Austin. '.repeat(12)}</p><h2>Why choose us</h2><img src="/a.jpg" alt="Crew on a roof" width="400" height="300">
<a href="tel:+15125550100">Call us: (512) 555-0100</a> <a class="btn" href="https://calendly.com/smith/estimate">Book a free estimate</a>
<form action="/send"><label for="e">Email</label><input id="e" type="email" name="email"><textarea name="message" aria-label="Message"></textarea><button>Get a quote</button></form></main></body></html>`;

export const BAD = `<html><head><title>${'Very long page title that keeps going and going '.repeat(3)}</title></head><body><div>Welcome</div><img src="/x.png"><img src="/y.png"><img src="/z.png">
<h3>Odd heading</h3><a href="/missing">Read more</a><a href="/also-missing">More</a><p>Short.</p></body></html>`;

export const DUP_A = '<html lang="en"><head><title>Same Title</title><meta name="description" content="Same description text here that is long enough to pass the length rule easily, yes."><meta name="viewport" content="width=device-width"></head><body><h1>A</h1><a href="/b">B page</a></body></html>';
export const DUP_B = '<html lang="en"><head><title>Same Title</title><meta name="description" content="Same description text here that is long enough to pass the length rule easily, yes."><meta name="viewport" content="width=device-width"></head><body><h1>B</h1><h1>Second</h1><a href="/">Home</a></body></html>';
export const NO_CTA = '<html lang="en"><head><title>Plain brochure site for a local plumber in town</title><meta name="viewport" content="width=device-width"></head><body><h1>Plumbing</h1><p>We fix pipes.</p><a href="/about">About</a></body></html>';
export const LOGIN = '<html><head><title>Sign in</title></head><body><form><input type="password" name="p"><button>Sign in</button></form></body></html>';

/** A fetcher over an in-memory site map: { '/path': { status, html, type } }. Records every call. */
export function memoryFetcher(site, origin = 'https://site.test') {
  const calls = []; let inflight = 0; let maxInflight = 0;
  const fetcher = async (url, opts = {}) => {
    calls.push({ url, method: opts.method || 'GET' });
    inflight += 1; maxInflight = Math.max(maxInflight, inflight);
    await new Promise((r) => setTimeout(r, 2));
    inflight -= 1;
    const u = new URL(url);
    if (u.origin !== origin) { const ext = site[u.href]; return ext ? { ok: ext.status < 400, status: ext.status, url: u.href, contentType: 'text/html', text: ext.html } : { ok: false, status: 0, url: u.href, error: 'network_error' }; }
    const e = site[u.pathname + u.search] || site[u.pathname];
    if (!e) return { ok: false, status: 404, url: u.href, contentType: 'text/html', text: '<html>nf</html>' };
    const st = e.status ?? 200;
    return { ok: st < 400, status: st, url: u.href, contentType: e.type || 'text/html', text: opts.method === 'HEAD' ? undefined : e.html };
  };
  return { fetcher, calls, get maxInflight() { return maxInflight; } };
}
