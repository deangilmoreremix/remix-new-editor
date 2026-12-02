// Public JVZoo funnel pages (/offer/<slug>): no app shell, no sign-in.
// Copy and prices live in data/funnelOffers.js. Buy links come from VITE_JVZOO_<KEY> env vars.
import { OFFERS, BUNDLE, getOffer, offerTotal } from '../data/funnelOffers.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const buyUrl = (key) => import.meta.env?.[`VITE_JVZOO_${key}`] || '';

const CSS = `
:root{--bg:#0b0b12;--card:#14141f;--line:rgba(255,255,255,.09);--fg:#f4f4f8;--mute:#a3a3b8;--accent:#8b7bff;--accent2:#34d399}
@media (prefers-color-scheme:light){:root{--bg:#f7f7fb;--card:#fff;--line:rgba(0,0,0,.1);--fg:#12121a;--mute:#555568;--accent:#5b46f0;--accent2:#047857}}
.of{background:var(--bg);color:var(--fg);font:16px/1.55 system-ui,sans-serif;min-height:100vh}
.of-w{max-width:880px;margin:0 auto;padding:0 16px}
.of-top{padding:28px 0 8px;font-size:13px;color:var(--mute);letter-spacing:.08em;text-transform:uppercase}
.of h1{font-size:clamp(30px,6vw,52px);line-height:1.08;margin:12px 0 16px;letter-spacing:-.02em}
.of-sub{font-size:19px;color:var(--mute);max-width:640px}
.of-free{margin:24px 0;padding:14px 16px;border:1px solid var(--line);border-left:3px solid var(--accent2);border-radius:8px;background:var(--card)}
.of-btn{display:inline-block;background:var(--accent);color:#fff;font-weight:700;padding:14px 26px;border-radius:10px;text-decoration:none;margin:8px 0}
.of-btn[aria-disabled=true]{opacity:.55;cursor:not-allowed}
.of-price{font-size:15px;color:var(--mute);margin-left:12px}
.of h2{font-size:24px;margin:44px 0 12px}
.of ul{padding:0;list-style:none}.of li{padding:10px 0 10px 28px;border-bottom:1px solid var(--line);position:relative}
.of li:before{content:"\\2713";position:absolute;left:0;color:var(--accent2);font-weight:700}
.of-tools{display:flex;flex-wrap:wrap;gap:8px}.of-tools span{border:1px solid var(--line);background:var(--card);border-radius:999px;padding:5px 12px;font-size:14px}
.of-note{color:var(--mute);font-size:14px;margin-top:12px}
.of-ladder{display:grid;gap:10px}.of-ladder a{display:flex;justify-content:space-between;gap:12px;padding:14px 16px;border:1px solid var(--line);border-radius:10px;background:var(--card);color:var(--fg);text-decoration:none}
.of-ladder a[aria-current=page]{border-color:var(--accent)}
.of-foot{padding:48px 0;color:var(--mute);font-size:14px}
`;

const buyButton = (key, price, label) => {
  const url = buyUrl(key);
  return `<a class="of-btn" ${url ? `href="${esc(url)}" rel="noopener"` : 'href="#buy" aria-disabled="true" title="Buy link not set yet"'} data-buy="${esc(key)}">${esc(label)}</a><span class="of-price">$${price} one time</span>`;
};

const ladder = (currentSlug) => `
<h2>The SmartVideo ladder</h2>
<div class="of-ladder">
${OFFERS.map((o) => `<a href="/offer/${o.slug}/" ${o.slug === currentSlug ? 'aria-current="page"' : ''}><span>${esc(o.name)}</span><strong>$${o.price}</strong></a>`).join('')}
<a href="/offer/bundle/" ${currentSlug === 'bundle' ? 'aria-current="page"' : ''}><span>${esc(BUNDLE.name)}</span><strong>$${BUNDLE.price}</strong></a>
</div>`;

export function renderOfferHtml(slug) {
  if (slug === 'bundle') {
    return `<div class="of"><div class="of-w">
<div class="of-top">SmartVideo</div>
<h1>${esc(BUNDLE.headline)}</h1><p class="of-sub">${esc(BUNDLE.sub)}</p>
${buyButton(BUNDLE.buyKey, BUNDLE.price, `Get the bundle`)}
<p class="of-note">Bought separately these are $${offerTotal()}.</p>
<h2>What is inside</h2>
<ul>${BUNDLE.includes.map((s) => { const o = getOffer(s); return `<li><a href="/offer/${o.slug}/" style="color:inherit">${esc(o.name)}</a>: ${esc(o.headline)}</li>`; }).join('')}</ul>
<h2>Bonuses</h2><ul>${BUNDLE.bonuses.map((b) => `<li>${esc(b)}</li>`).join('')}</ul>
${ladder('bundle')}
<div class="of-foot">Results vary with effort and market. AI tools run on your own key.</div>
</div></div>`;
  }
  const o = getOffer(slug);
  if (!o) return `<div class="of"><div class="of-w"><h1>Offer not found</h1>${ladder('')}</div></div>`;
  const next = o.next ? getOffer(o.next) : null;
  return `<div class="of"><div class="of-w">
<div class="of-top">${esc(o.step)} · ${esc(o.menuGroups.join(' + '))}</div>
<h1>${esc(o.headline)}</h1><p class="of-sub">${esc(o.sub)}</p>
<div class="of-free"><strong>No AI needed where it counts.</strong> ${esc(o.free)}</div>
${buyButton(o.buyKey, o.price, `Get ${o.name}`)}
<h2>What you get</h2><ul>${o.bullets.map((b) => `<li>${esc(b)}</li>`).join('')}</ul>
${o.note ? `<p class="of-note">${esc(o.note)}</p>` : ''}
<h2>The tools inside</h2><div class="of-tools">${o.tools.map((t) => `<span>${esc(t)}</span>`).join('')}</div>
${next ? `<h2>Next step</h2><p><a href="/offer/${next.slug}/" style="color:var(--accent)">${esc(next.name)} ($${next.price})</a>: ${esc(next.headline)}</p>` : ''}
${ladder(o.slug)}
<div class="of-foot">Results vary with effort and market. AI tools run on your own key.</div>
</div></div>`;
}

export function mountOfferPage(app, slug) {
  if (!document.getElementById('offer-css')) {
    const style = document.createElement('style');
    style.id = 'offer-css';
    style.textContent = CSS;
    document.head.appendChild(style);
  }
  const o = slug === 'bundle' ? BUNDLE : getOffer(slug);
  document.title = o ? `${o.name || BUNDLE.name} | SmartVideo` : 'SmartVideo offers';
  app.innerHTML = renderOfferHtml(slug);
}
