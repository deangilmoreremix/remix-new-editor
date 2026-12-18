// The technology a site is built on and where it is hosted, read from what every visitor receives: the page's HTML and the response headers
// (the idea behind Web-Check and Wappalyzer, without their lookups). It names the platform, the front-end libraries, the host or CDN and whether
// pages are compressed, and flags libraries that no longer receive security fixes. Nothing here is guessed from a name: each item is matched
// against a marker the site itself publishes, so an unrecognised site is reported as "not recognised", never as something it is not.
import { clip, finding as f, readable, result } from '../util.mjs';

const PLATFORMS = [
  ['WordPress', /\/wp-(content|includes|json)\/|name=["']generator["'][^>]*wordpress/i], ['Shopify', /cdn\.shopify\.com|Shopify\.theme|shopify-section/i], ['Wix', /static\.wixstatic\.com|wix-bolt|wixsite\.com|X-Wix-/i],
  ['Squarespace', /static1?\.squarespace\.com|squarespace-cdn|Static\.SQUARESPACE_CONTEXT/i], ['Webflow', /data-wf-(page|site)|assets\.website-files\.com|webflow\.js/i], ['Weebly', /editmysite\.com|weebly\.com\/files/i],
  ['GoDaddy Website Builder', /img1\.wsimg\.com|websites\.godaddy\.com|data-ux=["']/i], ['Drupal', /sites\/default\/files|Drupal\.settings|name=["']generator["'][^>]*drupal/i], ['Joomla', /\/media\/jui\/|name=["']generator["'][^>]*joomla/i],
  ['Ghost', /name=["']generator["'][^>]*ghost/i], ['HubSpot CMS', /hs-scripts\.com|hubspotusercontent|\/_hcms\//i], ['Duda', /dmcdn\.net|irp\.cdn-website\.com|dudaone/i], ['Magento', /\/static\/version\d+\/|Mage\.Cookies|magento/i],
  ['BigCommerce', /cdn\d*\.bigcommerce\.com|bigcommerce/i], ['Framer', /framerusercontent\.com|framer\.com\/m\//i], ['Carrd', /carrd\.co/i], ['Jimdo', /jimstatic\.com|jimdo/i],
];
const FRAMEWORKS = [
  ['Next.js', /\/_next\/static\/|__NEXT_DATA__/i], ['Nuxt', /\/_nuxt\/|__NUXT__/i], ['Gatsby', /\/page-data\/|___gatsby/i], ['Angular', /ng-version=|ng-app\b/i], ['Vue', /data-v-[0-9a-f]{6,}|vue(?:\.min)?\.js|__vue/i],
  ['React', /data-reactroot|react(?:-dom)?(?:\.production)?(?:\.min)?\.js|__REACT/i], ['Svelte', /svelte-[a-z0-9]{5,}|__sveltekit/i], ['Astro', /astro-island|\/_astro\//i], ['Bootstrap', /bootstrap(?:\.min)?\.(?:css|js)|\/bootstrap\/\d/i],
  ['Tailwind CSS', /tailwindcss|class=["'][^"']*\b(?:flex|grid)\b[^"']*\b(?:px|py|mt|mb)-\d/i], ['jQuery', /jquery[-.\d]*(?:\.min)?\.js|jquery\/\d/i],
];
const HEADERS = [
  ['Cloudflare', (h) => h['cf-ray'] || /cloudflare/i.test(h.server || '')], ['Vercel', (h) => h['x-vercel-id'] || /vercel/i.test(h.server || '')], ['Netlify', (h) => h['x-nf-request-id'] || /netlify/i.test(h.server || '')],
  ['Amazon CloudFront', (h) => h['x-amz-cf-id'] || /cloudfront/i.test(h.via || '')], ['Fastly', (h) => /fastly/i.test(h['x-served-by'] || h.via || '') || h['x-fastly-request-id']], ['Akamai', (h) => /akamai/i.test(h.server || '') || h['x-akamai-transformed']],
  ['GitHub Pages', (h) => h['x-github-request-id'] || /github\.com/i.test(h.server || '')], ['Azure', (h) => h['x-azure-ref'] || h['x-ms-request-id']], ['Google Cloud', (h) => /google frontend|gws|gse/i.test(h.server || '')],
  ['WP Engine', (h) => h['x-powered-by'] && /wp engine/i.test(h['x-powered-by'])], ['Kinsta', (h) => h['x-kinsta-cache']],
  ['Sucuri', (h) => h['x-sucuri-id'] || /sucuri/i.test(h.server || '')], ['Wix', (h) => h['x-wix-request-id']], ['Squarespace', (h) => /squarespace/i.test(h.server || '')], ['Shopify', (h) => h['x-shopid'] || h['x-shopify-stage']],
];
// Versions that no longer get security fixes. Only flagged when the page names the version.
const EOL = [
  [/jquery[-/.@]([12]\.\d+(?:\.\d+)?)(?!\d)/i, 'jQuery', (v) => `jQuery ${v} (jQuery 3 or later is supported)`], [/bootstrap[-/.@](3\.\d+(?:\.\d+)?)/i, 'Bootstrap', (v) => `Bootstrap ${v} (Bootstrap 5 is current)`],
  [/angular(?:js)?[-/.](1\.\d+(?:\.\d+)?)(?:\.min)?\.js|ajax\.googleapis\.com\/ajax\/libs\/angularjs\/(1\.\d+\.\d+)/i, 'AngularJS', (v) => `AngularJS ${v} (support ended in 2022)`],
  [/\bphp\/([45]\.\d+(?:\.\d+)?|7\.[0-3](?:\.\d+)?)\b/i, 'PHP', (v) => `PHP ${v} (no longer supported)`],
];

export async function technology(ctx) {
  const { home } = ctx;
  const pages = ctx.pages.filter(readable);
  const out = [];
  const html = pages.slice(0, 3).map((p) => p.html || '').join('\n').slice(0, 900_000);
  const headers = Object.fromEntries(Object.entries(home.headers || {}).map(([k, v]) => [k.toLowerCase(), Array.isArray(v) ? v.join(', ') : String(v)]));
  const generator = (home.$('meta[name="generator"]').attr('content') || '').trim();

  const platform = (PLATFORMS.find(([, re]) => re.test(html + ' ' + generator)) || [])[0] || null;
  const found = FRAMEWORKS.filter(([, re]) => re.test(html)).map(([n]) => n);
  // Next.js and Gatsby are built on React, so naming React as well adds nothing.
  const frameworks = found.filter((n) => !(n === 'React' && (found.includes('Next.js') || found.includes('Gatsby'))));
  const hosts = HEADERS.filter(([, test]) => { try { return Boolean(test(headers)); } catch { return false; } }).map(([n]) => n);
  const server = clip((headers.server || '').replace(/[^\x20-\x7e]/g, ''), 60);
  const versions = []; const seenEol = new Set();
  for (const [re, name, text] of EOL) {
    const m = re.exec(html + ' ' + (headers['x-powered-by'] || '') + ' ' + (headers.server || ''));
    if (m && !seenEol.has(name)) { seenEol.add(name); versions.push(text(m[1] || m[2] || '')); }
  }

  if (platform || frameworks.length || generator) out.push(f('info', `Built with ${[platform, ...frameworks.slice(0, 4)].filter(Boolean).join(', ') || clip(generator, 40)}${generator && platform && !generator.toLowerCase().includes(platform.toLowerCase().split(' ')[0]) ? ` (generator: ${clip(generator, 40)})` : ''}.`));
  else out.push(f('info', 'The site’s platform was not recognised from its pages, which is common for custom-built sites.'));
  if (hosts.length || server) out.push(f('info', `Served ${hosts.length ? `through ${hosts.slice(0, 3).join(', ')}` : 'directly'}${server ? ` (server: ${server})` : ''}.`));

  const enc = String(headers['content-encoding'] || '').toLowerCase();
  if (home.bytes > 20_000 || enc) {
    out.push(/br|gzip|zstd|deflate/.test(enc) ? f('pass', `Pages are compressed (${enc.split(',')[0].trim()}), so they download faster.`) : f('warn', `The homepage (${Math.round(home.bytes / 1024)} KB) is sent uncompressed, so it downloads slower than it needs to.`, 'Turn on gzip or Brotli compression in the host or CDN settings. It typically cuts HTML, CSS and JavaScript size by two thirds.'));
  }
  const cache = String(headers['cache-control'] || '');
  if (/no-store|no-cache/i.test(cache) && !/max-age=[1-9]/.test(cache) && !hosts.length) out.push(f('info', 'The homepage tells browsers not to cache it. That is safe, but a short cache (a few minutes) on a CDN would make repeat visits and traffic spikes cheaper.'));

  if (versions.length) out.push(f('warn', `Libraries that no longer get security fixes were found: ${versions.slice(0, 4).join('; ')}.`, 'Update or replace these libraries. Old versions have publicly known vulnerabilities that attackers scan for.', 2));
  else if (platform || frameworks.length) out.push(f('pass', 'No end-of-life libraries were named in the pages.'));

  const powered = clip(headers['x-powered-by'] || '', 40);
  return result('technology', 'Technology and hosting', out, { platform, generator: clip(generator, 60) || null, frameworks, hosting: hosts, server: server || null, poweredBy: powered || null, compression: enc || null, eol: versions });
}
