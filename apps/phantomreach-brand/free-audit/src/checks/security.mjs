import { finding as f, hostOf, result } from '../util.mjs';

const HEADERS = [
  ['strict-transport-security', 'HSTS (Strict-Transport-Security)', 'Add a Strict-Transport-Security header so browsers only ever use https.', 'https'],
  ['content-security-policy', 'Content-Security-Policy', 'Add a Content-Security-Policy to limit where scripts can load from.'],
  ['x-content-type-options', 'X-Content-Type-Options', 'Add X-Content-Type-Options: nosniff.'],
  ['referrer-policy', 'Referrer-Policy', 'Add Referrer-Policy: strict-origin-when-cross-origin.'],
];

/** https, security headers, the TLS certificate, and mixed content. */
export async function security(ctx) {
  const { home } = ctx;
  const out = [];
  const isHttps = new URL(home.url).protocol === 'https:';
  out.push(isHttps ? f('pass', 'The site is served over https.', undefined, 3) : f('fail', 'The site is served over plain http, so browsers warn visitors and rank it lower.', 'Install a certificate (most hosts offer one free) and serve everything over https.', 3));

  if (isHttps) {
    try {
      const r = await ctx.fetch(`http://${hostOf(home.url)}/`, { followRedirects: false, method: 'GET', maxBytes: 20_000, timeoutMs: 8000 });
      const loc = String(r.headers.location || '');
      out.push([301, 302, 307, 308].includes(r.status) && /^https:/i.test(new URL(loc, r.url).href) ? f('pass', 'Visitors who type http:// are sent on to https://.') : f('warn', 'The plain http:// address does not redirect to https://.', 'Add a site-wide redirect from http to https.'));
    } catch { out.push(f('info', 'The http:// address could not be reached to test the redirect.')); }
  }

  for (const [name, label, fix, only] of HEADERS) {
    if (only === 'https' && !isHttps) continue;
    const v = home.headers[name];
    out.push(v ? f('pass', `${label} is set.`, undefined, 0.5) : f('warn', `${label} is not set.`, fix, 0.5));
  }
  const framed = home.headers['x-frame-options'] || /frame-ancestors/i.test(String(home.headers['content-security-policy'] || ''));
  out.push(framed ? f('pass', 'The page is protected from being framed by other sites.', undefined, 0.5) : f('warn', 'Other sites can put this page in a frame (clickjacking).', 'Add X-Frame-Options: SAMEORIGIN or a CSP frame-ancestors rule.', 0.5));
  const banner = [home.headers.server, home.headers['x-powered-by']].filter((s) => s && /\d/.test(s));
  if (banner.length) out.push(f('info', `The server announces its software and version (${banner.join(', ')}), which helps attackers pick exploits.`));

  let tls = null;
  if (isHttps) {
    try { tls = await ctx.probeTls(hostOf(home.url)); } catch { tls = { error: 'FAILED' }; }
    if (tls && !tls.error) {
      const days = tls.validTo ? Math.floor((new Date(tls.validTo).getTime() - ctx.now()) / 86_400_000) : null;
      if (!tls.authorized || home.certError) out.push(f('fail', `The security certificate is not trusted (${tls.authError || home.certError}).`, 'Replace it with a valid certificate that covers this exact address.', 3));
      else if (days !== null && days < 0) out.push(f('fail', 'The security certificate has expired.', 'Renew the certificate now.', 3));
      else if (days !== null && days < 14) out.push(f('warn', `The security certificate expires in ${days} days.`, 'Renew it, and turn on automatic renewal.', 2));
      else out.push(f('pass', `The security certificate is valid${days !== null ? ` for another ${days} days` : ''}${tls.issuer ? ` (issued by ${tls.issuer})` : ''}.`, undefined, 2));
      out.push(/TLSv1\.[23]/.test(tls.protocol || '') ? f('pass', `The connection uses ${tls.protocol}.`, undefined, 0.5) : f('warn', `The connection negotiates ${tls.protocol || 'an old protocol'}.`, 'Disable TLS 1.0 and 1.1 on the server.', 0.5));
    } else out.push(f('info', 'The security certificate could not be inspected.'));

    const mixed = [];
    home.$('script[src],link[rel="stylesheet"][href],img[src],iframe[src],video[src],audio[src],source[src]').each((_, el) => {
      const v = home.$(el).attr('src') || home.$(el).attr('href') || '';
      if (/^http:\/\//i.test(v)) mixed.push(v);
    });
    out.push(mixed.length ? f('fail', `${mixed.length} resource${mixed.length > 1 ? 's load' : ' loads'} over plain http on an https page (mixed content), which browsers block or flag.`, 'Change those addresses to https://.', 2) : f('pass', 'No mixed content on the homepage.'));
  }
  return result('security', 'Security and trust', out, { https: isHttps, tls, headers: Object.fromEntries(HEADERS.map(([n]) => [n, Boolean(home.headers[n])])) });
}
