// Two small websites for the tests: one built reasonably well (with a few flaws on purpose), and one that is a bare shell.
import http from 'node:http';

const sentence = 'We repair burst pipes, fix leaking taps and install new boilers for homes across Austin, and our friendly engineers arrive on time every day. ';
const para = sentence.repeat(14);

export function goodSite(port) {
  const base = `http://127.0.0.1:${port}`;
  const page = (title, body, extra = '') => `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${title}</title>
<meta name="description" content="Fast, friendly emergency plumbing in Austin, Texas. Call us any hour for repairs, boilers and leaks fixed the same day.">
<meta name="viewport" content="width=device-width, initial-scale=1"><link rel="canonical" href="${base}/"><link rel="icon" href="/favicon.ico">
<link rel="stylesheet" href="/style.css"><link rel="alternate" type="application/rss+xml" href="/feed.xml">
<meta property="og:title" content="Acme Plumbing"><meta property="og:description" content="Emergency plumber"><meta property="og:image" content="${base}/share.png"><meta property="og:url" content="${base}/">
<meta name="twitter:card" content="summary_large_image">
<script type="application/ld+json">{"@context":"https://schema.org","@type":"Plumber","name":"Acme Plumbing","telephone":"+1 512-555-0100","address":{"@type":"PostalAddress","streetAddress":"1 Main St","addressLocality":"Austin","addressRegion":"TX","postalCode":"78701"},"openingHours":"Mo-Fr 08:00-17:00"}</script>
<script async src="https://www.googletagmanager.com/gtag/js?id=G-TEST"></script>${extra}</head><body>
<header><a class="logo" href="/"><img src="/logo.png" alt="Acme Plumbing logo"></a><nav><a href="/about">About</a> <a href="/contact">Contact</a> <a href="/missing">Old page</a> <a href="/private">Staff</a></nav></header>
<main>${body}</main><footer>© 2026 Acme Plumbing · <a href="https://www.facebook.com/acmeplumbing">Facebook</a> <a href="https://www.instagram.com/acmeplumbing">Instagram</a></footer></body></html>`;
  const routes = {
    '/': page('Acme Plumbing | Emergency plumber in Austin TX', `<h1>Austin’s trusted emergency plumber</h1><h2>What we do</h2><p>${para}</p><h2>Why choose us</h2><p>${para}</p>
      <p><a href="/contact">Book a free quote</a> <a href="tel:+15125550100">Call us</a> <a href="/about">Learn more</a></p><iframe src="https://www.youtube.com/embed/abc123" title="Intro"></iframe>
      <img src="/a.png" alt="Pipe repair"><blockquote>What our customers say: “Brilliant service, five stars.”</blockquote><a href="https://example.invalid/broken">Partner</a>`),
    '/about': page('About Acme Plumbing', `<h1>About us</h1><p>${para}</p>`),
    '/contact': page('Contact Acme Plumbing', `<h1>Contact</h1><p>${para}</p><form action="/send"><label for="n">Name</label><input id="n" name="n"><button>Send</button></form>`),
    '/private': page('Private', '<h1>Private</h1>'),
  };
  const server = http.createServer((req, res) => {
    const path = new URL(req.url, base).pathname;
    const send = (status, type, body, headers = {}) => { res.writeHead(status, { 'content-type': type, ...headers }); res.end(req.method === 'HEAD' ? undefined : body); };
    if (routes[path]) return send(200, 'text/html; charset=utf-8', routes[path], { 'x-content-type-options': 'nosniff' });
    if (path === '/robots.txt') return send(200, 'text/plain', `User-agent: *\nDisallow: /private\nSitemap: ${base}/sitemap.xml\n`);
    if (path === '/sitemap.xml') return send(200, 'application/xml', `<?xml version="1.0"?><urlset><url><loc>${base}/</loc></url><url><loc>${base}/about</loc></url><url><loc>${base}/private</loc></url></urlset>`);
    if (path === '/feed.xml') return send(200, 'application/rss+xml', '<?xml version="1.0"?><rss><channel><item><title>Winter tips</title><pubDate>Mon, 04 May 2026 09:00:00 GMT</pubDate></item><item><title>Boilers</title><pubDate>Mon, 02 Mar 2026 09:00:00 GMT</pubDate></item></channel></rss>');
    if (path === '/style.css') return send(200, 'text/css', 'body{font-family:"Inter",sans-serif;color:#222}a{color:#0057b8}.btn{background:#0057b8}h1{color:#0a3d62}.cta{background:#e67e22}.x{color:#e67e22}.y{color:#0a3d62}');
    if (path === '/favicon.ico' || path === '/logo.png' || path === '/a.png') return send(200, 'image/png', 'x');
    if (path === '/to-metadata') return send(302, 'text/plain', '', { location: 'http://169.254.169.254/latest/meta-data/' });
    return send(404, 'text/html', '<h1>Not found</h1>');
  });
  return new Promise((resolve) => server.listen(port, '127.0.0.1', () => resolve(server)));
}

export function bareSite(port) {
  const server = http.createServer((req, res) => {
    if (new URL(req.url, 'http://x').pathname === '/') {
      res.writeHead(200, { 'content-type': 'text/html', server: 'Apache/2.4.41 (Ubuntu)' });
      return res.end('<html><head></head><body><div id="app"></div><img src="/hero.jpg"><a href="/gone">More</a><script src="/a.js"></script><script src="/b.js"></script><script src="/c.js"></script><script src="/d.js"></script></body></html>');
    }
    res.writeHead(200, { 'content-type': 'text/html' }); // answers 200 for everything: a soft 404
    return res.end('<html><body>Hello</body></html>');
  });
  return new Promise((resolve) => server.listen(port, '127.0.0.1', () => resolve(server)));
}

export const listen = async (make) => { const probe = http.createServer(); await new Promise((r) => probe.listen(0, '127.0.0.1', r)); const port = probe.address().port; await new Promise((r) => probe.close(r)); const server = await make(port); return { server, port }; };
