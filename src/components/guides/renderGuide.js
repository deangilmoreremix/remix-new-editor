// HTML for the public studio guide pages: /studios (hub) and /studios/<slug>.
// Pure string functions (no DOM) so the build-time prerender
// (scripts/build-studio-guides.mjs) writes exactly what the browser renders.

import { SITE_NAME, GUIDE_CATEGORIES } from '../../data/studioGuides.core.js';
import { outcomeSlugs } from '../landing/studioGoals.js';

export const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Prose from the knowledge files: a blank line in the text starts a new paragraph. Only use inside a <p>.
export const escP = (s) => esc(String(s ?? '').trim()).replace(/\s*\n\s*\n\s*/g, '</p><p>');

// Slugs and routes are URL-safe by construction (see studioGuides.test.js); escaped anyway.
const guideHref = (slug) => esc(`/studios/${encodeURIComponent(slug)}/`);
const studioHref = (route) => esc(`/${route}`);

export const GUIDE_CSS = `
.sg{--bg:#050505;--panel:#0a0a0a;--panel2:#141414;--line:rgba(255,255,255,.09);--text:#e7e9ee;--mute:#9aa1ae;--accent:#d9ff00;--accent2:#c4e600;
  background:var(--bg);color:var(--text);min-height:100vh;font-family:Inter,system-ui,-apple-system,Segoe UI,Roboto,sans-serif;line-height:1.6;-webkit-font-smoothing:antialiased}
.sg *{box-sizing:border-box}
.sg a{color:inherit}
.sg{text-align:left;overflow-wrap:break-word;hyphens:manual}
.sg p,.sg dd,.sg li{text-align:left;text-wrap:pretty;max-width:72ch}
.sg-dl dd,.sg-gloss dd,.sg-table td,.sg-ul li,.sg-steps li,.sg-small li,.sg-chips li{white-space:pre-line}
.sg-chips li,.sg-card p,.sg-gloss dd,.sg-dl dd,.sg-faq details p,.sg-tile p,.sg-def,.sg-steps li,.sg-small li{max-width:none}
.sg p+p{margin-top:.85em}
.sg h1,.sg h2,.sg h3{text-wrap:balance;text-align:left}
.sg-band,.sg-band h2,.sg-band p{text-align:center;text-wrap:balance}
.sg-wrap{max-width:1180px;margin:0 auto;padding:0 20px}
.sg-top{position:sticky;top:0;z-index:20;background:rgba(5,5,5,.9);backdrop-filter:blur(10px);border-bottom:1px solid var(--line)}
.sg-top .sg-wrap{display:flex;align-items:center;gap:16px;height:60px}
.sg-logo{font-weight:800;text-decoration:none;letter-spacing:-.01em;white-space:nowrap}
.sg-logo span{color:var(--accent)}
.sg-top nav{margin-left:auto;display:flex;gap:6px;align-items:center}
.sg-top nav a{text-decoration:none;color:var(--mute);font-size:14px;padding:6px 10px;border-radius:8px;white-space:nowrap}
.sg-top nav a:hover{color:var(--text)}
.sg-btn{display:inline-flex;align-items:center;gap:8px;text-decoration:none;font-weight:700;border-radius:12px;padding:12px 20px;font-size:15px;border:1px solid transparent;transition:.2s}
.sg-btn.primary{background:var(--accent);color:#000 !important}
.sg-btn.primary:hover{background:var(--accent2);box-shadow:0 0 20px rgba(196,230,0,.4)}
.sg-btn.ghost{border-color:rgba(217,255,0,.45);color:#f4ffcc !important}
.sg-btn.ghost:hover{background:rgba(217,255,0,.1)}
.sg-top .sg-btn{padding:8px 14px;font-size:14px}
.sg-crumbs{font-size:13px;color:var(--mute);padding:20px 0 0}
.sg-crumbs a{text-decoration:none;color:var(--mute)}
.sg-crumbs a:hover{color:var(--accent)}
.sg-hero{display:grid;grid-template-columns:1.05fr 1fr;gap:40px;align-items:center;padding:28px 0 48px}
.sg-eyebrow{display:inline-block;font-size:12px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:var(--accent2);border:1px solid rgba(217,255,0,.3);background:rgba(217,255,0,.08);padding:5px 12px;border-radius:999px;margin-bottom:16px}
.sg h1{font-size:clamp(32px,5vw,54px);line-height:1.08;margin:0 0 16px;font-weight:900;letter-spacing:-.02em}
.sg h1 em{font-style:normal;color:var(--accent)}
.sg-tag{font-size:20px;font-weight:600;color:var(--text);margin:0 0 12px}
.sg-lead{font-size:18px;color:#c7cbd3;margin:0 0 14px}
.sg-best{font-size:15px;color:var(--mute);margin:0 0 24px}
.sg-cta{display:flex;flex-wrap:wrap;gap:12px}
.sg-shot{border-radius:16px;overflow:hidden;border:1px solid var(--line);background:var(--panel);box-shadow:0 20px 60px rgba(0,0,0,.5)}
.sg-shot img{display:block;width:100%;height:auto;aspect-ratio:16/10;object-fit:cover;object-position:top center}
.sg-toc{border:1px solid var(--line);background:var(--panel);border-radius:14px;padding:16px 20px;margin:0 0 48px}
.sg-toc strong{display:block;font-size:13px;letter-spacing:.1em;text-transform:uppercase;color:var(--mute);margin-bottom:8px}
.sg-toc ul{list-style:none;margin:0;padding:0;display:flex;flex-wrap:wrap;gap:8px}
.sg-toc a{display:inline-block;text-decoration:none;font-size:14px;padding:5px 12px;border-radius:999px;background:var(--panel2);border:1px solid var(--line)}
.sg-toc a:hover{border-color:var(--accent);color:var(--accent)}
.sg-sec{padding:0 0 56px;scroll-margin-top:80px}
.sg h2{font-size:clamp(24px,3.2vw,34px);margin:0 0 8px;font-weight:800;letter-spacing:-.01em}
.sg-sub{color:var(--mute);margin:0 0 28px;max-width:760px}
.sg h3{font-size:20px;margin:0 0 10px;font-weight:700}
.sg-tour{position:relative;max-width:960px}
.sg-tour video{display:block;width:100%;max-width:960px;aspect-ratio:16/10;border-radius:16px;border:1px solid var(--line);background:#000;box-shadow:0 20px 60px rgba(0,0,0,.5)}
.sg-play{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:96px;height:96px;border-radius:50%;border:0;background:var(--accent);cursor:pointer;display:grid;place-items:center;box-shadow:0 12px 44px rgba(0,0,0,.65),0 0 0 8px rgba(217,255,0,.18);transition:transform .2s,box-shadow .2s}
.sg-play::before{content:"";width:0;height:0;border-style:solid;border-width:17px 0 17px 28px;border-color:transparent transparent transparent #0a0a0c;margin-left:7px}
.sg-play:hover,.sg-play:focus-visible{transform:translate(-50%,-50%) scale(1.07);box-shadow:0 12px 44px rgba(0,0,0,.65),0 0 0 10px rgba(217,255,0,.3)}
.sg-play[hidden]{display:none}
.sg-vids .sg-tour{max-width:none}
.sg-vids .sg-tour video{aspect-ratio:16/9}
.sg-vids .sg-play{width:68px;height:68px}
.sg-vids .sg-play::before{border-width:12px 0 12px 20px;margin-left:5px}
.sg-vids .sg-card h3{margin:14px 0 6px}
.sg-vids .sg-card:first-child{grid-column:1/-1}
.sg-tour-len{position:absolute;left:16px;top:16px;padding:6px 12px;border-radius:999px;background:rgba(10,10,12,.82);border:1px solid rgba(217,255,0,.45);color:#f4ffcc;font-size:13px;font-weight:700;letter-spacing:.04em;pointer-events:none}
.sg-play[hidden]~.sg-tour-len{display:none}
.sg-clips{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:20px;margin:0}
.sg-clip{margin:0;border:1px solid var(--line);background:var(--panel);border-radius:16px;overflow:hidden}
.sg-clip video{display:block;width:100%;aspect-ratio:16/9;background:#000}
.sg-clip figcaption{padding:14px 16px 16px}
.sg-clip strong{display:block;font-size:16px}
.sg-clip-len{display:inline-block;margin-left:8px;font-size:12px;font-weight:700;color:var(--accent);letter-spacing:.04em}
.sg-clip p{margin:6px 0 0;color:#c7cbd3;font-size:14px}
.sg-fclips{display:grid;gap:14px;margin-top:18px}
.sg-fclips .sg-clip{border-radius:12px}
.sg-wt{display:grid;grid-template-columns:minmax(0,1.7fr) minmax(0,1fr);gap:28px;align-items:start}
.sg-wt .sg-tour video{aspect-ratio:16/9}
.sg-overview .sg-tour video{aspect-ratio:16/9}
.sg-wt-now{max-width:960px;margin-top:16px}
.sg-wt-now h3{margin:0 0 6px}
.sg-wt-now p{margin:0;color:#c7cbd3}
.sg-wt-list{list-style:none;margin:0;padding:0;display:grid;gap:8px;max-height:560px;overflow:auto}
.sg-wt-item{display:grid;grid-template-columns:104px minmax(0,1fr);gap:12px;align-items:center;width:100%;text-align:left;padding:8px;border-radius:12px;border:1px solid var(--line);background:var(--panel);color:inherit;cursor:pointer}
.sg-wt-item img{display:block;width:104px;aspect-ratio:16/9;object-fit:cover;border-radius:8px;background:#000}
.sg-wt-item:hover,.sg-wt-item:focus-visible,.sg-wt-item[aria-pressed="true"]{border-color:var(--accent)}
.sg-wt-item b{display:block;font-size:14px;line-height:1.3}
.sg-wt-item small{display:block;margin-top:2px;font-size:12px;color:var(--mute)}
@media(max-width:860px){.sg-wt{grid-template-columns:1fr}.sg-wt-list{max-height:none}}
.sg-overview p{color:#c7cbd3;max-width:860px}

.sg-chips{display:flex;flex-wrap:wrap;gap:8px;margin:16px 0 0;padding:0;list-style:none}
.sg-chips li{font-size:13px;padding:6px 12px;border-radius:10px;background:var(--panel2);border:1px solid var(--line);color:#d4d7de}
.sg-feature{display:grid;grid-template-columns:1fr 1fr;gap:32px;align-items:start;padding:28px;border:1px solid var(--line);background:var(--panel);border-radius:18px;margin:0 0 20px;scroll-margin-top:80px}
.sg-feature:nth-child(even) .sg-shot{order:2}
.sg-feature .sg-num{font-size:12px;font-weight:800;color:var(--accent);letter-spacing:.12em}
.sg-def{color:#d4d7de;margin:0 0 16px}
.sg-dl{margin:0;display:grid;gap:12px}
.sg-dl div{border-left:2px solid var(--line);padding-left:12px}
.sg-dl dt{font-size:12px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:var(--mute)}
.sg-dl dd{margin:2px 0 0;font-size:15px;color:#d4d7de}
.sg-dl .why{border-color:var(--accent2)}
.sg-dl .need{border-color:var(--accent)}
.sg-dl .limit{border-color:#f59e0b}
.sg-cap{font-size:12px;color:var(--mute);padding:8px 12px;border-top:1px solid var(--line)}
.sg-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:16px}
.sg-card{border:1px solid var(--line);background:var(--panel);border-radius:14px;padding:20px}
.sg-card p{margin:0;color:#c7cbd3;font-size:15px}
.sg-card .meta{font-size:13px;color:var(--mute);margin-top:8px}
.sg-steps{counter-reset:s;list-style:none;margin:0;padding:0;display:grid;gap:12px;max-width:860px}
.sg-steps li{counter-increment:s;position:relative;padding:14px 16px 14px 56px;border:1px solid var(--line);border-radius:12px;background:var(--panel)}
.sg-steps li::before{content:counter(s);position:absolute;left:14px;top:12px;width:28px;height:28px;border-radius:50%;background:rgba(217,255,0,.15);color:var(--accent);font-weight:800;display:grid;place-items:center;font-size:14px}
.sg-small{list-style:decimal;margin:8px 0 0 18px;padding:0;color:#c7cbd3;font-size:14px}
.sg-ul{list-style:disc;margin:0;padding:0 0 0 22px;color:#c7cbd3;display:grid;gap:6px;max-width:860px}
.sg-ul li{display:list-item}
.sg-ul li::marker{color:var(--accent)}
.sg-ul.sg-longfeat{margin-top:24px}
.sg-table{width:100%;border-collapse:collapse;font-size:14px;border:1px solid var(--line);border-radius:12px;overflow:hidden}
.sg-table th,.sg-table td{text-align:left;padding:12px 14px;border-bottom:1px solid var(--line);vertical-align:top}
.sg-table th{background:var(--panel2);font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:var(--mute)}
.sg-table td{color:#d4d7de}
.sg-req{font-size:11px;font-weight:700;padding:2px 8px;border-radius:999px;background:rgba(217,255,0,.15);color:var(--accent);white-space:nowrap}
.sg-opt{font-size:11px;font-weight:700;padding:2px 8px;border-radius:999px;background:var(--panel2);color:var(--mute);white-space:nowrap}
.sg-scroll{overflow-x:auto}
.sg-gloss{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:12px;margin:0}
.sg-gloss div{border:1px solid var(--line);background:var(--panel);border-radius:12px;padding:14px 16px}
.sg-gloss dt{font-weight:700;color:var(--text)}
.sg-gloss dd{margin:4px 0 0;color:#c7cbd3;font-size:14px}
.sg-faq details{border:1px solid var(--line);background:var(--panel);border-radius:12px;margin:0 0 10px;max-width:900px}
.sg-faq summary{cursor:pointer;padding:16px 18px;font-weight:600;list-style:none}
.sg-faq summary::-webkit-details-marker{display:none}
.sg-faq summary::after{content:'+';float:right;color:var(--accent);font-weight:800}
.sg-faq details[open] summary::after{content:'–'}
.sg-faq details p{margin:0;padding:0 18px 16px;color:#c7cbd3}
.sg-rel{display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:16px}
.sg-tile{display:block;text-decoration:none;border:1px solid var(--line);background:var(--panel);border-radius:14px;overflow:hidden;transition:.2s}
.sg-tile:hover{border-color:rgba(217,255,0,.6);transform:translateY(-2px)}
.sg-tile img{display:block;width:100%;aspect-ratio:16/9;object-fit:cover;object-position:top center;background:var(--panel2)}
.sg-tile div{padding:14px 16px}
.sg-tile strong{display:block;margin-bottom:4px}
.sg-tile p{margin:0;font-size:14px;color:var(--mute)}
.sg-tile .count{display:inline-block;margin-top:10px;font-size:12px;color:var(--accent);font-weight:700}
.sg-band{border:1px solid rgba(217,255,0,.3);background:linear-gradient(135deg,rgba(217,255,0,.08),rgba(217,255,0,.06),rgba(255,255,255,.02));border-radius:22px;padding:40px;text-align:center;margin:0 0 56px}
.sg-band p{color:#c7cbd3;max-width:640px;margin:8px auto 20px}
.sg-band .sg-cta{justify-content:center}
.sg-foot{border-top:1px solid var(--line);padding:28px 0 40px;font-size:13px;color:var(--mute)}
.sg-foot .sg-wrap{display:flex;flex-wrap:wrap;gap:12px 20px;justify-content:space-between}
.sg-foot nav{display:flex;flex-wrap:wrap;gap:14px}
.sg-foot .sg-dir{flex-basis:100%;display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:20px 28px;margin-bottom:12px}
.sg-foot .sg-dir strong{display:block;color:#fff;font-size:13px;margin-bottom:8px}
.sg-foot .sg-dir ul{list-style:none;margin:0;padding:0;display:grid;gap:5px}
.sg-foot a{text-decoration:none;color:var(--mute)}
.sg-foot a:hover{color:var(--accent)}
.sg-cat{margin:0 0 48px;scroll-margin-top:80px}
.sg-cat h3{margin-top:24px}
.sg-facts{grid-template-columns:repeat(auto-fit,minmax(260px,1fr));margin:20px 0 0}
.sg-facts h3{margin:0 0 10px;font-size:16px}
.sg-facts .sg-limits{border-color:rgba(245,158,11,.4)}
.sg-how a{color:var(--accent);font-weight:700}
.sg-note{border:1px solid rgba(245,158,11,.4);background:rgba(245,158,11,.08);border-radius:12px;padding:12px 16px;margin:20px 0 0;font-size:14px}
.sg-appbar{display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin:0 0 20px}
.sg-appsearch{flex:1 1 220px;min-width:0;background:var(--panel);border:1px solid var(--line);border-radius:12px;color:var(--text);padding:10px 14px;font:inherit;font-size:14px}
.sg-appsearch:focus{outline:none;border-color:var(--accent)}
.sg-appchips{display:flex;flex-wrap:wrap;gap:8px}
.sg-chip{background:var(--panel2);border:1px solid var(--line);color:#d4d7de;border-radius:999px;padding:6px 12px;font:inherit;font-size:13px;cursor:pointer}
.sg-chip:hover{border-color:var(--accent);color:var(--accent)}
.sg-chip[aria-pressed="true"]{background:rgba(217,255,0,.15);border-color:var(--accent);color:var(--accent)}
.sg-appgrp{margin:0 0 32px}
.sg-appgrp h3{display:flex;align-items:baseline;gap:8px}
.sg-appgrp h3 span{font-size:13px;font-weight:600;color:var(--mute)}
.sg-apps{display:grid;grid-template-columns:repeat(auto-fill,minmax(190px,1fr));gap:14px}
.sg-app{position:relative;display:block;text-align:left;width:100%;padding:0;font:inherit;color:inherit;cursor:pointer;border:1px solid var(--line);background:var(--panel);border-radius:14px;overflow:hidden;transition:.2s}
.sg-app:hover,.sg-app:focus-visible{border-color:rgba(217,255,0,.6);transform:translateY(-2px);outline:none}
.sg-app img{display:block;width:100%;aspect-ratio:4/3;object-fit:cover;background:var(--panel2)}
.sg-app div{padding:10px 12px 12px}
.sg-app strong{display:block;font-size:14px;margin-bottom:2px}
.sg-app p{margin:0;font-size:12px;color:var(--mute);display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.sg-kind{position:absolute;top:8px;left:8px;font-size:10px;font-weight:800;letter-spacing:.08em;text-transform:uppercase;padding:2px 8px;border-radius:999px;background:rgba(0,0,0,.7);color:var(--accent);border:1px solid rgba(217,255,0,.35)}
.sg-app[hidden],.sg-appgrp[hidden]{display:none}
.sg-noapps{color:var(--mute);margin:0}
.sg-pv{position:fixed;inset:0;z-index:2147483000;display:grid;place-items:center;background:rgba(0,0,0,.78);padding:16px}
.sg-pv[hidden]{display:none}
.sg-pv-box{display:flex;flex-direction:column;width:min(1180px,100%);height:min(860px,100%);background:var(--panel);border:1px solid var(--line);border-radius:18px;overflow:hidden;box-shadow:0 30px 90px rgba(0,0,0,.6)}
.sg-pv-head{display:flex;flex-wrap:wrap;align-items:center;gap:10px;padding:10px 14px;border-bottom:1px solid var(--line)}
.sg-pv-head strong{font-size:16px}
.sg-pv-count{font-size:12px;color:var(--mute);margin-right:auto}
.sg-pv-head button{background:var(--panel2);border:1px solid var(--line);color:var(--text);border-radius:10px;padding:6px 12px;font:inherit;font-size:14px;cursor:pointer}
.sg-pv-head button:hover{border-color:var(--accent);color:var(--accent)}
.sg-pv-head .sg-btn{padding:6px 12px;font-size:13px}
.sg-pv-frame{flex:1;width:100%;border:0;background:#050505}
@media (max-width:860px){
  .sg-hero,.sg-feature{grid-template-columns:1fr;gap:20px}
  .sg-feature{padding:18px}
  .sg-feature:nth-child(even) .sg-shot{order:0}
  .sg-top nav a.hide-sm{display:none}
  .sg-band{padding:28px 18px}
}
@media (max-width:480px){.sg-wrap{padding:0 16px}.sg-top nav a:not(.sg-btn){display:none}}
`;

export function topBar() {
  return `<header class="sg-top"><div class="sg-wrap">
  <a class="sg-logo" href="/">Smart Video <span>AI Studio</span></a>
  <nav aria-label="Main">
    <a href="/outcomes/">Outcomes</a>
    <a href="/demos/">Demos</a>
    <a href="/studios/" class="hide-sm">All studio guides</a>
    <a href="/apps" class="hide-sm">Open the app</a>
    <a href="/signup" class="sg-btn primary">Get started</a>
  </nav></div></header>`;
}

export function footer(guides, groups = []) {
  const cats = GUIDE_CATEGORIES.map((c) => `<a href="/studios/#${esc(slugCat(c.id))}">${esc(c.title)}</a>`).join('');
  // Every guide links to every other guide from here, so link weight flows across all of them.
  const dir = groups.map((c) => `<div><strong>${esc(c.title)}</strong><ul>${c.guides.map((x) => `<li><a href="${guideHref(x.slug)}" title="${esc(`${x.name}: ${x.shortDescription}`)}">${esc(x.name)}</a></li>`).join('')}</ul></div>`).join('');
  return `<footer class="sg-foot"><div class="sg-wrap">
  <nav class="sg-dir" aria-label="All studio guides">${dir}</nav>
  <span>© ${new Date().getFullYear()} ${esc(SITE_NAME)} · ${guides} studio guides</span>
  <nav aria-label="Guides">${cats}<a href="/">Home</a><a href="/outcomes/">Outcomes</a><a href="/demos/">Studio demos</a><a href="/privacy/">Privacy Policy</a><a href="/terms/">Terms of Service</a></nav></div></footer>`;
}
const slugCat = (id) => 'cat-' + id.toLowerCase().replace(/[^a-z0-9]+/g, '-');

export function img(src, alt, eager = false) {
  return `<img src="${esc(src)}" alt="${esc(alt)}" width="1440" height="900" ${eager ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async">`;
}

export function section(id, title, sub, body) {
  return `<section class="sg-sec" id="${id}" aria-labelledby="${id}-h"><h2 id="${id}-h">${esc(title)}</h2>${sub ? `<p class="sg-sub">${esc(sub)}</p>` : ''}${body}</section>`;
}

const clipTime = (sec) => `${Math.floor((sec || 0) / 60)}:${String((sec || 0) % 60).padStart(2, '0')}`;

/** One demo clip: a plain captioned <video> (no script needed, so it also works in the prerendered page). */
function clipCard(c) {
  return `<figure class="sg-clip"><video controls preload="none" playsinline poster="${esc(c.poster)}" src="${esc(c.video)}" aria-label="${esc(c.title)} demo video"></video>
  <figcaption><strong>${esc(c.title)}<span class="sg-clip-len">${clipTime(c.seconds)}</span></strong>${c.summary ? `<p>${esc(c.summary)}</p>` : ''}</figcaption></figure>`;
}

export function featureCard(g, f, i) {
  const rows = [
    f.whyToUse && `<div class="why"><dt>Why use it</dt><dd>${esc(f.whyToUse)}</dd></div>`,
    f.inputRequired && `<div class="need"><dt>What you need</dt><dd>${esc(f.inputRequired)}</dd></div>`,
    f.restrictions && `<div class="limit"><dt>Limits and rules</dt><dd>${esc(f.restrictions)}</dd></div>`,
  ].filter(Boolean).join('');
  return `<article class="sg-feature" id="feature-${esc(f.id)}">
  <figure class="sg-shot" style="margin:0"><a href="${esc(f.screenshot)}" target="_blank" rel="noopener" title="Open full-size screenshot">${img(f.screenshot, `${f.name} in ${g.name}`)}</a><figcaption class="sg-cap">${esc(f.name)}${f.hasOwnScreenshot ? '' : ` · ${esc(g.name)}`}</figcaption></figure>
  <div><div class="sg-num">FEATURE ${String(i + 1).padStart(2, '0')}</div><h3>${esc(f.name)}</h3>
  <p class="sg-def"><strong>What it is:</strong> ${escP(f.definition)}</p><dl class="sg-dl">${rows}</dl>${f.clips && f.clips.length ? `<div class="sg-fclips" aria-label="${esc(f.name)} demo videos">${f.clips.map(clipCard).join('')}</div>` : ''}</div></article>`;
}

/** The Edit Studio's apps: filterable cards (plain HTML so it prerenders) plus the preview dialog the page script opens. */
function appsShowcase(g) {
  const sc = g.appsShowcase;
  if (!sc || !sc.total) return '';
  const chips = [`<button type="button" class="sg-chip" data-app-cat="all" aria-pressed="true">All (${sc.total})</button>`]
    .concat(sc.groups.map((c) => `<button type="button" class="sg-chip" data-app-cat="${esc(c.key)}" aria-pressed="false">${esc(c.label)} (${c.apps.length})</button>`)).join('');
  const groups = sc.groups.map((c) => `<div class="sg-appgrp" data-app-group="${esc(c.key)}"><h3>${esc(c.label)} <span>${c.apps.length} apps</span></h3><div class="sg-apps">${c.apps.map((a) =>
    `<button type="button" class="sg-app" data-app-slug="${esc(a.slug)}" data-app-name="${esc(a.name)}" data-app-text="${esc((a.name + ' ' + a.description).toLowerCase())}" aria-label="Preview ${esc(a.name)}">${a.thumbnail ? `<img src="${esc(a.thumbnail)}" alt="" width="400" height="300" loading="lazy" decoding="async">` : ''}<span class="sg-kind">${a.kind === 'video' ? 'Video' : 'Image'}</span><div><strong>${esc(a.name)}</strong><p>${esc(a.description)}</p></div></button>`).join('')}</div></div>`).join('');
  return section('apps', `All ${sc.total} apps in ${g.name}`,
    'One-click looks and effects for photos and video. Pick any app to open a live preview of its real controls, prompt box and price. Nothing is generated in the preview.',
    `<div class="sg-appbar"><input class="sg-appsearch" type="search" data-app-search placeholder="Search ${sc.total} apps" aria-label="Search apps"><div class="sg-appchips" role="group" aria-label="App categories">${chips}</div></div>
    ${groups}<p class="sg-noapps" data-app-empty hidden>No apps match that search.</p>
    <div class="sg-pv" data-app-preview hidden role="dialog" aria-modal="true" aria-labelledby="app-preview-title"><div class="sg-pv-box"><div class="sg-pv-head">
      <strong id="app-preview-title" data-pv-title></strong><span class="sg-pv-count" data-pv-count></span>
      <button type="button" data-pv-prev aria-label="Previous app">←</button><button type="button" data-pv-next aria-label="Next app">→</button>
      <a class="sg-btn ghost" data-pv-open href="/edit" target="_top">Open in Edit Studio</a><button type="button" data-pv-close aria-label="Close preview">✕</button></div>
      <iframe class="sg-pv-frame" data-pv-frame title="Live app preview" loading="lazy"></iframe></div></div>`);
}

const clock = (seconds) => `${Math.floor(seconds / 60)}:${String(Math.round(seconds) % 60).padStart(2, '0')}`;

/** The personalization walkthrough: one player and a list of every video in it (src/data/personalizationTour.js). */
function walkthroughSection(g) {
  const videos = g.walkthrough.videos;
  const first = videos[0];
  const items = videos.map((v, i) => `<li><button type="button" class="sg-wt-item" aria-pressed="${i === 0}" data-src="${esc(v.mp4)}" data-poster="${esc(v.poster)}" data-captions="${esc(v.captions || '')}" data-title="${esc(v.title)}" data-summary="${esc(v.summary)}" data-len="${clock(v.seconds)}"><img src="${esc(v.poster)}" alt="" width="208" height="117" loading="lazy" decoding="async"><span><b>${v.order ? `${v.order}. ` : ''}${esc(v.title)}</b><small>${clock(v.seconds)}</small></span></button></li>`).join('');
  return section('walkthrough', 'Personalization walkthrough: from a website to a finished video',
    `The Personalization modal is where you turn a business website into a personalized video. Watch the whole thing, or pick one of its ${videos.length - 1} steps below. Each video is explained in the text under the player.`,
    `<div class="sg-wt" data-wt>
      <div>
        <div class="sg-tour"><video controls preload="none" playsinline poster="${esc(first.poster)}" src="${esc(first.mp4)}" aria-label="${esc(first.title)}"><track kind="captions" label="English" srclang="en" src="${esc(first.captions)}" default></video><button type="button" class="sg-play" aria-label="Play the walkthrough video, ${clock(first.seconds)}"></button><span class="sg-tour-len">VIDEO · ${clock(first.seconds)}</span></div>
        <div class="sg-wt-now" aria-live="polite"><h3 data-wt-title>${esc(first.title)}</h3><p data-wt-summary>${esc(first.summary)}</p></div>
      </div>
      <ol class="sg-wt-list" aria-label="Walkthrough videos">${items}</ol>
    </div>`);
}

/**
 * Make the tour video's play button work. The events are bound here, not as inline attributes, because the dev server's
 * content security policy blocks inline handlers. Call it after the guide HTML is in the page. Safe to call twice.
 */
export function wireTourVideo(root = document) {
  root.querySelectorAll('.sg-tour').forEach((box) => {
    const video = box.querySelector('video');
    const play = box.querySelector('.sg-play');
    if (!video || !play || box.dataset.wired) return;
    box.dataset.wired = '1';
    // If playback cannot start (for example the file failed to load), uncover the player so its own controls and
    // error message are visible and the viewer can retry, instead of leaving the big button over a dead video.
    play.addEventListener('click', () => {
      video.play().catch((err) => { play.hidden = true; console.warn('[guide] tour video could not start:', err && err.message); });
    });
    video.addEventListener('play', () => { play.hidden = true; });
    video.addEventListener('ended', () => { play.hidden = false; });
  });
}

/**
 * Make the walkthrough's chapter list work: choosing an item loads that video into the page's player, updates the
 * explanation under it and starts playing. Bound here (not inline) for the same content-security-policy reason as
 * wireTourVideo. Call it after the guide HTML is in the page. Safe to call twice.
 */
export function wireWalkthrough(root = document) {
  root.querySelectorAll('[data-wt]').forEach((box) => {
    if (box.dataset.wired) return;
    box.dataset.wired = '1';
    const video = box.querySelector('video');
    const play = box.querySelector('.sg-play');
    const title = box.querySelector('[data-wt-title]');
    const summary = box.querySelector('[data-wt-summary]');
    const len = box.querySelector('.sg-tour-len');
    const items = Array.from(box.querySelectorAll('.sg-wt-item'));
    if (!video || !items.length) return;
    items.forEach((item) => item.addEventListener('click', () => {
      items.forEach((i) => i.setAttribute('aria-pressed', String(i === item)));
      video.pause();
      video.poster = item.dataset.poster || '';
      video.querySelectorAll('track').forEach((t) => t.remove());
      if (item.dataset.captions) {
        // Captions are the same file for the whole tour, so only that video has them.
        const track = document.createElement('track');
        track.kind = 'captions'; track.label = 'English'; track.srclang = 'en'; track.src = item.dataset.captions; track.default = true;
        video.appendChild(track);
      }
      video.src = item.dataset.src;
      video.setAttribute('aria-label', item.dataset.title);
      if (title) title.textContent = item.dataset.title;
      if (summary) summary.textContent = item.dataset.summary;
      if (len) len.textContent = `VIDEO · ${item.dataset.len}`;
      if (play) play.hidden = true;
      video.play().catch((err) => { if (play) play.hidden = false; console.warn('[guide] walkthrough video could not start:', err && err.message); });
    }));
  });
}

/** Full HTML (inside #app) for one studio guide. */
export function renderGuideHtml(g, allCount, groups = []) {
  const toc = [];
  const parts = [];
  const add = (id, label, html) => { if (html) { toc.push([id, label]); parts.push(html); } };

  const mm = g.tour ? `${Math.floor(g.tour.seconds / 60)}:${String(g.tour.seconds % 60).padStart(2, '0')}` : '';
  const pm = g.promo ? `${Math.floor(g.promo.seconds / 60)}:${String(g.promo.seconds % 60).padStart(2, '0')}` : '';
  const promoTrack = g.promo?.captions ? `<track kind="captions" label="English" srclang="en" src="${esc(g.promo.captions)}" default>` : '';
  add('promo', 'Promo video', g.promo && section('promo', `See ${g.promo.name} in action`, `A ${pm} look at what ${g.promo.name} does.`,
    `<div class="sg-tour"><video controls preload="none" playsinline poster="${esc(g.promo.poster)}" src="${esc(g.promo.src)}" aria-label="${esc(g.promo.name)} promo video">${promoTrack}</video><button type="button" class="sg-play" aria-label="Play the ${esc(g.promo.name)} promo video, ${pm}"></button><span class="sg-tour-len">VIDEO · ${pm}</span></div>`));
  // The tour video is the hero media (below), so a guide with a tour opens with the video ready to play.
  // The poster is the guide's own overview screenshot (a /guides/<slug>/ file); a guide without one has a generic fallback
  // thumbnail elsewhere, so use the tour's own frame instead.
  const tourHero = g.tour
    ? `<figure id="tour" class="sg-shot-video" style="margin:0;scroll-margin-top:80px"><div class="sg-tour"><video controls preload="none" playsinline poster="${esc(/^\/guides\//.test(g.overview || '') ? g.overview : g.tour.poster)}" src="${esc(g.tour.video)}" aria-label="${esc(g.name)} tour video"></video><button type="button" class="sg-play" data-keep-fill aria-label="Play the ${esc(g.name)} tour video, ${mm}"></button><span class="sg-tour-len">VIDEO · ${mm}</span></div><figcaption class="sg-cap">Watch the ${esc(g.name)} tour: a ${mm} captioned walkthrough of the studio, with a sample file and prompt.</figcaption></figure>`
    : '';
  const reelMm = g.reel ? `${Math.floor(g.reel.seconds / 60)}:${String(g.reel.seconds % 60).padStart(2, '0')}` : '';
  add('reel', 'Step-by-step reel', g.reel && section('reel', `${g.name} in ${Math.round(g.reel.seconds)} seconds`, `A ${reelMm} reel of the real studio, from opening it to the finished result. Music only, no narration.`,
    `<div class="sg-tour"><video controls preload="none" playsinline poster="${esc(g.reel.poster)}" src="${esc(g.reel.src)}" aria-label="${esc(g.name)} step-by-step reel"></video><button type="button" class="sg-play" aria-label="Play the ${esc(g.name)} reel, ${reelMm}"></button><span class="sg-tour-len">VIDEO · ${reelMm}</span></div>`));

  add('demos', `Feature demos (${(g.clips || []).length})`, g.clips && g.clips.length && section('demos', `${g.name} feature demos`,
    g.clipsSubset ? `${g.clips.length} short screen recordings with a voice-over, made in the real editor. Press play and turn your sound on.` : `${g.clips.length} short screen recordings, one per feature, made in the real editor with real typing. Most are silent, with on-screen captions; some of the earlier ones include a voice-over. Each one also appears next to its feature below.`,
    `<div class="sg-clips">${g.clips.map(clipCard).join('')}</div>`));
  add('walkthrough', 'Walkthrough', g.walkthrough && walkthroughSection(g));
  // Walkthrough videos for the feature (src/data/featureVideos.json). Same player as the tour; the wiring handles every .sg-tour.
  const vids = arr(g.videos);
  const mmss = (n) => `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`;
  // Videos that carry a `group` (featureVideos.json) get a sub-heading per group, in the order they first appear; the rest show as one grid.
  const GROUP_LABELS = { before: 'Get a video to publish', retarget: 'Retarget' };
  const vidCard = (v) => `<div class="sg-card"><div class="sg-tour"><video controls preload="none" playsinline poster="${esc(v.poster)}" src="${esc(v.src)}" aria-label="${esc(v.title)}"></video><button type="button" class="sg-play" aria-label="Play: ${esc(v.title)}, ${mmss(v.seconds)}"></button><span class="sg-tour-len">VIDEO · ${mmss(v.seconds)}</span></div><h3>${esc(v.title)}</h3><p>${esc(v.description)}</p></div>`;
  const vidGroups = [];
  for (const v of vids) {
    const key = v.group || '';
    let grp = vidGroups.find((x) => x.key === key);
    if (!grp) { grp = { key, items: [] }; vidGroups.push(grp); }
    grp.items.push(v);
  }
  const GROUP_ORDER = Object.keys(GROUP_LABELS);
  const groupRank = (key) => (!key ? -1 : GROUP_ORDER.includes(key) ? GROUP_ORDER.indexOf(key) : GROUP_ORDER.length); // videos without a group lead, with no heading
  vidGroups.sort((a, b) => groupRank(a.key) - groupRank(b.key)); // stable: groups outside the list keep their order
  const vidsHtml = vidGroups.map((grp) => `${grp.key && vidGroups.length > 1 ? `<h3 class="sg-vidgroup" style="margin:${grp === vidGroups[0] ? '0' : '28px'} 0 12px">${esc(GROUP_LABELS[grp.key] || grp.key)}</h3>` : ''}<div class="sg-grid sg-vids">${grp.items.map(vidCard).join('')}</div>`).join('');
  add('walkthroughs', `Video walkthroughs (${vids.length})`, vids.length && section('walkthroughs', `${g.name} in video`, 'Screen recordings of this feature in the real app. Each clip is captioned on screen, and the written steps are further down this page.', vidsHtml));

  add('overview', 'Overview', section('overview', `What is ${g.name}?`, '', `<div class="sg-overview">
    <p>${escP(g.fullDescription || g.description)}</p>
    ${g.whenToUse.length ? `<h3 style="margin-top:24px">When to use it</h3><ul class="sg-ul">${g.whenToUse.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
    ${g.keyFeatures.some((k) => k.length <= 160) ? `<ul class="sg-chips" aria-label="Key features">${g.keyFeatures.filter((k) => k.length <= 160).map((k) => `<li>${esc(k)}</li>`).join('')}</ul>` : ''}
    ${g.keyFeatures.some((k) => k.length > 160) ? `<ul class="sg-ul sg-longfeat" aria-label="More key features">${g.keyFeatures.filter((k) => k.length > 160).map((k) => `<li>${escP(k).replace(/<\/p><p>/g, '<br><br>')}</li>`).join('')}</ul>` : ''}</div>`));

  add('features', `Features (${g.features.length})`, g.features.length && section('features', `Every ${g.name} feature, explained`,
    `${g.features.length} features, each with a definition, why you would use it, what it needs and its limits.`,
    g.features.map((f, i) => featureCard(g, f, i)).join('')));

  add('apps', `Apps (${g.appsShowcase?.total || 0})`, appsShowcase(g));

  add('how-it-works', 'How it works', g.steps.length && section('how-it-works', `How to use ${g.name}`, g.howToUse ? '' : '',
    `<ol class="sg-steps">${g.steps.map((s) => `<li>${esc(s)}</li>`).join('')}</ol>`));

  add('modes', 'Modes', g.modes.length && section('modes', 'Generation modes', 'The ways this studio can work, and when to pick each one.',
    `<div class="sg-grid">${g.modes.map((m) => `<div class="sg-card"><h3>${esc(m.mode)}</h3><p>${escP(m.description)}</p>${m.useCase ? `<div class="meta">Best for: ${esc(m.useCase)}</div>` : ''}</div>`).join('')}</div>`));

  add('inputs', 'Inputs & outputs', (g.inputs.length || g.outputs.length) && section('inputs', 'Inputs and outputs', 'What you give the studio, and what you get back.',
    `${g.inputs.length ? `<div class="sg-scroll"><table class="sg-table"><thead><tr><th>Input</th><th>Description</th><th>When to use</th><th>Rules</th></tr></thead><tbody>${g.inputs.map((x) => `<tr><td><strong>${esc(x.name)}</strong><br>${x.required ? '<span class="sg-req">Required</span>' : '<span class="sg-opt">Optional</span>'}</td><td>${esc(x.description)}</td><td>${esc(x.whenToUse)}</td><td>${esc(x.restrictions)}</td></tr>`).join('')}</tbody></table></div>` : ''}
    ${g.outputs.length ? `<h3 style="margin-top:28px">What you get</h3><ul class="sg-ul">${g.outputs.map((o) => `<li>${esc(o)}</li>`).join('')}</ul>` : ''}`));

  add('use-cases', 'Use cases', (g.useCases.length || g.workflows.length) && section('use-cases', 'Use cases and example workflows', 'Real jobs you can do, step by step.',
    `<div class="sg-grid">${g.useCases.map((u) => `<div class="sg-card"><h3>${esc(u.title)}</h3>${u.description ? `<p>${escP(u.description)}</p>` : ''}${arr(u.steps).length ? `<ol class="sg-small">${u.steps.map((s) => `<li>${esc(s)}</li>`).join('')}</ol>` : ''}${u.expectedOutput ? `<div class="meta">Result: ${esc(u.expectedOutput)}</div>` : ''}</div>`).join('')}
    ${g.workflows.map((w) => `<div class="sg-card"><h3>${esc(w.title)}</h3>${arr(w.steps).length ? `<ol class="sg-small">${w.steps.map((s) => `<li>${esc(s)}</li>`).join('')}</ol>` : ''}</div>`).join('')}</div>`));

  add('tips', 'Tips', g.tips.length && section('tips', 'Tips and best practices', '', `<ul class="sg-ul">${g.tips.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>`));

  add('limitations', 'Limitations', (g.limitations.length || g.problems.length) && section('limitations', 'Limitations and troubleshooting', 'Know the limits before you start, and how to fix common problems.',
    `${g.limitations.length ? `<div class="sg-scroll"><table class="sg-table"><thead><tr><th>Limitation</th><th>What it means</th><th>Workaround</th></tr></thead><tbody>${g.limitations.map((l) => `<tr><td><strong>${esc(l.limitation)}</strong></td><td>${esc(l.impact)}</td><td>${esc(l.workaround)}</td></tr>`).join('')}</tbody></table></div>` : ''}
    ${g.problems.length ? `<div class="sg-grid" style="margin-top:20px">${g.problems.map((p) => `<div class="sg-card"><h3>${esc(p.problem)}</h3>${p.whyItHappens ? `<p><strong>Why:</strong> ${escP(p.whyItHappens)}</p>` : ''}${p.howToFix ? `<div class="meta"><strong>Fix:</strong> ${esc(p.howToFix)}</div>` : ''}</div>`).join('')}</div>` : ''}`));

  add('glossary', 'Glossary', g.glossary.length && section('glossary', 'Glossary', `Terms used in ${g.name}.`,
    `<dl class="sg-gloss">${g.glossary.map((x) => `<div><dt>${esc(x.term)}</dt><dd>${esc(x.definition)}</dd></div>`).join('')}</dl>`));

  add('faq', 'FAQ', g.faqs.length && section('faq', 'Frequently asked questions', '',
    `<div class="sg-faq">${g.faqs.map((q) => `<details><summary>${esc(q.question)}</summary><p>${escP(q.answer)}</p></details>`).join('')}</div>`));

  add('related', 'Related studios', g.related.length && section('related', 'Related studios', 'Studios that work well alongside this one.',
    `<div class="sg-rel">${g.related.map((r) => `<a class="sg-tile" href="${guideHref(r.slug)}">${img(r.thumbnail, r.name)}<div><strong>${esc(r.name)}</strong><p>${esc(r.why || r.shortDescription)}</p></div></a>`).join('')}</div>`));

  return `<div class="sg" data-guide="${esc(g.slug)}">${topBar()}<main class="sg-wrap">
  <nav class="sg-crumbs" aria-label="Breadcrumb"><a href="/">Home</a> / <a href="/studios/">Studio guides</a> / <span aria-current="page">${esc(g.name)}</span></nav>
  <section class="sg-hero"><div>
    <span class="sg-eyebrow">${esc(categoryTitle(g.category))} · Feature guide</span>
    <h1>${esc(g.name)} <em>Feature Guide</em></h1>
    ${g.shortDescription ? `<p class="sg-tag">${esc(g.shortDescription)}</p>` : ''}
    <p class="sg-lead">${escP(g.description)}</p>
    ${g.bestFor ? `<p class="sg-best"><strong>Best for:</strong> ${esc(g.bestFor)}</p>` : ''}
    <div class="sg-cta"><a class="sg-btn primary" href="${studioHref(g.openRoute || g.route)}">Open ${esc(g.name)} →</a>${g.tour ? `<a class="sg-btn ghost" href="#tour"><span aria-hidden="true">▶</span> Watch the tour · ${Math.floor(g.tour.seconds / 60)}:${String(g.tour.seconds % 60).padStart(2, '0')}</a>` : ''}<a class="sg-btn ghost" href="#features">See all ${g.features.length} features</a>${g.slug === 'smartwarmupai' ? '<a class="sg-btn ghost" href="/email-warmup/">Feature pages</a>' : ''}</div>
  </div>${tourHero || `<figure class="sg-shot" style="margin:0">${img(g.overview, `${g.name} screenshot`, true)}</figure>`}</section>
  <nav class="sg-toc" aria-label="On this page"><strong>On this page</strong><ul>${toc.map(([id, l]) => `<li><a href="#${id}">${esc(l)}</a></li>`).join('')}</ul></nav>
  ${parts.join('')}
  <div class="sg-band"><h2>Try ${esc(g.name)} now</h2><p>Open the studio and put these features to work, or browse the guides for all ${allCount} studios.</p>
  <div class="sg-cta"><a class="sg-btn primary" href="${studioHref(g.openRoute || g.route)}">Open ${esc(g.name)}</a><a class="sg-btn ghost" href="/studios/">All studio guides</a></div></div>
  </main>${footer(allCount, groups)}</div>`;
}

const arr = (v) => (Array.isArray(v) ? v : []);
const categoryTitle = (id) => GUIDE_CATEGORIES.find((c) => c.id === id)?.title || id;

/** Full HTML (inside #app) for the /studios hub. */
export const HUB_OVERVIEW = { src: '/landing-videos/b-feature-reel.mp4', poster: '/landing-videos/b-feature-reel.poster.webp', seconds: 52 };

export function renderHubHtml(groups, total, notFound = '') {
  const featureTotal = groups.reduce((n, c) => n + c.guides.reduce((m, g) => m + g.features.length, 0), 0);
  return `<div class="sg" data-guide="hub">${topBar()}<main class="sg-wrap">
  <nav class="sg-crumbs" aria-label="Breadcrumb"><a href="/">Home</a> / <span aria-current="page">Studio guides</span></nav>
  ${notFound ? `<div class="sg-note">We couldn't find a guide called “${esc(notFound)}”. Here are all of them.</div>` : ''}
  <section class="sg-hero" style="grid-template-columns:1fr"><div>
    <span class="sg-eyebrow">Feature guides</span>
    <h1>Every studio in ${esc(SITE_NAME)}, <em>explained</em></h1>
    <p class="sg-lead">${total} studios and ${featureTotal} features. Each guide covers what the studio does, every feature with a definition and screenshot, how to use it, inputs and outputs, limits, a glossary and FAQs.</p>
    <div class="sg-cta"><a class="sg-btn primary" href="/apps">Open the app</a><a class="sg-btn ghost" href="/demos/">Watch studio demos</a><a class="sg-btn ghost" href="/signup">Get started</a></div>
  </div></section>
  <section class="sg-overview" id="overview" aria-labelledby="overview-h" style="margin:8px 0 28px"><h2 id="overview-h">See the whole platform in under a minute</h2><p class="sg-sub">A ${HUB_OVERVIEW.seconds}-second tour of the real studios. Music only, no narration.</p>
    <div class="sg-tour"><video controls preload="none" playsinline poster="${esc(HUB_OVERVIEW.poster)}" src="${esc(HUB_OVERVIEW.src)}" aria-label="Smart Video AI Studio overview"></video><button type="button" class="sg-play" aria-label="Play the platform overview, 0:${HUB_OVERVIEW.seconds}"></button><span class="sg-tour-len">VIDEO · 0:${HUB_OVERVIEW.seconds}</span></div></section>
  <nav class="sg-toc" aria-label="Categories"><strong>Categories</strong><ul>${groups.map((c) => `<li><a href="#${slugCat(c.id)}">${esc(c.title)} (${c.guides.length})</a></li>`).join('')}</ul></nav>
  ${groups.map((c) => `<section class="sg-cat" id="${slugCat(c.id)}" aria-labelledby="${slugCat(c.id)}-h"><h2 id="${slugCat(c.id)}-h">${esc(c.title)}</h2><p class="sg-sub">${esc(c.blurb)}</p>
    <div class="sg-rel">${c.guides.map((g) => `<a class="sg-tile" href="${guideHref(g.slug)}">${img(g.thumbnail, g.name)}<div><strong>${esc(g.name)}</strong><p>${esc(g.shortDescription)}</p><span class="count">${g.features.length} features →</span></div></a>`).join('')}</div></section>`).join('')}
  </main>${footer(total, groups)}</div>`;
}

/** ISO 8601 duration for schema.org, e.g. 127 -> PT2M7S. */
export const isoDuration = (sec) => { const t = Math.max(0, Math.round(Number(sec) || 0)); return `PT${Math.floor(t / 60)}M${t % 60}S`; };
// The tour data has no upload date, so use the build date (stable within one build).
/** Body HTML of a legal page (/privacy, /terms), same shell as the guides. */
export function renderLegalHtml(page, guideCount = 0, groups = []) {
  const block = (b) => (typeof b === 'string' ? `<p>${esc(b)}</p>` : `<ul>${b.list.map((li) => `<li>${esc(li)}</li>`).join('')}</ul>`);
  const toc = page.sections.map((s) => `<li><a href="#${esc(s.id)}">${esc(s.heading)}</a></li>`).join('');
  const secs = page.sections.map((s) => `<section class="sg-legal-sec" id="${esc(s.id)}"><h2>${esc(s.heading)}</h2>${s.body.map(block).join('')}</section>`).join('');
  return `<div class="sg" data-legal="${esc(page.slug)}">${topBar()}<main class="sg-wrap sg-legal">
    <h1>${esc(page.title)}</h1>
    <p class="sg-sub">${esc(page.operator)} · Last updated <time datetime="${esc(page.updated)}">${esc(page.updatedLabel)}</time></p>
    <p>${esc(page.intro)}</p>
    <nav class="sg-legal-toc" aria-label="Contents"><strong>Contents</strong><ol>${toc}</ol></nav>
    ${secs}
  </main>${footer(guideCount, groups)}</div>`;
}

export const LEGAL_CSS = `
.sg-legal{max-width:820px;padding-top:36px;padding-bottom:40px}
.sg-legal h1{font-size:clamp(28px,5vw,40px);line-height:1.15;margin:0 0 8px;letter-spacing:-.02em}
.sg-legal h2{font-size:20px;margin:0 0 10px;color:#fff}
.sg-legal p,.sg-legal li{color:#cfd3dc}
.sg-legal ul{padding-left:20px;display:grid;gap:8px}
.sg-legal-sec{padding:22px 0 0;scroll-margin-top:80px}
.sg-legal-toc{background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:16px 20px;margin:20px 0 8px}
.sg-legal-toc ol{margin:8px 0 0;padding-left:20px;columns:2;column-gap:28px;font-size:14px}
.sg-legal-toc a{color:var(--mute);text-decoration:none}.sg-legal-toc a:hover{color:var(--accent)}
@media (max-width:640px){.sg-legal-toc ol{columns:1}}
`;

// Fixed date the tour videos were published, so it doesn't change on every deploy.
const VIDEO_UPLOAD_DATE = '2026-12-01';
export const videoUploadDate = () => VIDEO_UPLOAD_DATE;

/** Head metadata for a guide (or the hub when g is null). */
export function guideHead(g, origin, groups) {
  const o = String(origin || '').replace(/\/$/, '');
  const abs = (p) => (/^https?:/.test(p) ? p : o + p);
  if (!g) {
    const all = groups.flatMap((c) => c.guides);
    const url = `${o}/studios/`;
    return {
      title: `All Studio Feature Guides | ${SITE_NAME}`,
      description: `Guides to all ${all.length} studios in ${SITE_NAME}: every feature defined and shown, how to use it, inputs, outputs, limits and FAQs.`,
      keywords: 'ai video studio guide, ai image studio features, smart video ai studio features, ai video tools guide',
      canonical: url,
      image: abs('/thumbnails/heroes/video.webp'),
      jsonLd: [
        {
 '@context': 'https://schema.org', '@type': 'CollectionPage', name: 'Studio Feature Guides', url,
          mainEntity: { '@type': 'ItemList', itemListElement: all.map((x, i) => ({ '@type': 'ListItem', position: i + 1, name: x.name, url: `${o}/studios/${x.slug}/` })) } 
},
        {
 '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: `${o}/` },
          { '@type': 'ListItem', position: 2, name: 'Studio guides', item: url }] 
},
      ],
    };
  }
  const url = `${o}/studios/${g.slug}/`;
  const jsonLd = [
    {
 '@context': 'https://schema.org', '@type': 'SoftwareApplication', name: g.name, applicationCategory: 'MultimediaApplication', operatingSystem: 'Web',
      description: g.description, url, image: abs(g.overview), featureList: g.features.map((f) => f.name).join(', '),
      isPartOf: { '@type': 'SoftwareApplication', name: SITE_NAME, url: `${o}/` } 
},
    {
 '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: `${o}/` },
      { '@type': 'ListItem', position: 2, name: 'Studio guides', item: `${o}/studios/` },
      { '@type': 'ListItem', position: 3, name: g.name, item: url }] 
},
  ];
  if (g.tour) {
    jsonLd.push({
      '@context': 'https://schema.org', '@type': 'VideoObject', name: `${g.name} tour`,
      description: `A captioned walkthrough of ${g.name}: ${g.shortDescription || g.description}`,
      thumbnailUrl: abs(/^\/guides\//.test(g.overview || '') ? g.overview : abs(g.tour.poster)), uploadDate: videoUploadDate(),
      duration: isoDuration(g.tour.seconds), contentUrl: abs(g.tour.video), embedUrl: url, inLanguage: 'en',
    });
  }
  if (g.steps.length) jsonLd.push({ '@context': 'https://schema.org', '@type': 'HowTo', name: `How to use ${g.name}`, step: g.steps.map((s, i) => ({ '@type': 'HowToStep', position: i + 1, text: s })) });
  if (g.faqs.length) jsonLd.push({ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: g.faqs.map((q) => ({ '@type': 'Question', name: q.question, acceptedAnswer: { '@type': 'Answer', text: q.answer } })) });
  return { title: g.seo.title, description: g.seo.description, keywords: g.seo.keywords, canonical: url, image: abs(g.overview), jsonLd };
}

/** Head metadata for a legal page. */
export function legalHead(page, origin) {
  const o = String(origin || '').replace(/\/$/, '');
  const url = `${o}/${page.slug}/`;
  return {
    title: `${page.title} | ${SITE_NAME}`,
    description: page.description,
    keywords: `${page.title.toLowerCase()}, ${SITE_NAME.toLowerCase()}`,
    canonical: url,
    image: `${o}/thumbnails/heroes/video.webp`,
    jsonLd: [
      { '@context': 'https://schema.org', '@type': 'WebPage', name: page.title, url, description: page.description, dateModified: page.updated, isPartOf: { '@type': 'WebSite', name: SITE_NAME, url: `${o}/` } },
      { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: `${o}/` },
        { '@type': 'ListItem', position: 2, name: page.title, item: url }] },
    ],
  };
}

const guideCount = (g) => (Array.isArray(g.features) ? g.features.length : Number(g.features) || 0);
const mmss = (sec) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;

const guidesBySlug = (groups) => new Map(groups.flatMap((c) => c.guides).map((g) => [g.slug, g]));

/** Body HTML of the Outcomes page (/outcomes): goals, each with its studios and their guide links. The studio count comes from `groups`, so the build and the app always agree. */
export function renderOutcomesHtml(goals, groups, tours = {}) {
  const bySlug = guidesBySlug(groups);
  const total = bySlug.size;
  const featureTotal = [...bySlug.values()].reduce((n, g) => n + guideCount(g), 0);
  const tile = (g) => `<a class="sg-tile" href="${guideHref(g.slug)}" title="${esc(`${g.name}: ${g.shortDescription}`)}">${img(g.thumbnail, `${g.name} screenshot`)}<div><strong>${esc(g.name)}</strong><p>${esc(g.shortDescription)}</p><span class="count">${tours[g.slug]?.seconds ? `▶ Watch tour · ${mmss(tours[g.slug].seconds)} · ` : ''}${guideCount(g)} features →</span></div></a>`;
  const list = (items) => `<ul class="sg-ul">${items.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>`;
  const how = (x) => `<h3>How you get there</h3><ol class="sg-steps sg-how">${x.steps.filter((s) => bySlug.has(s.slug)).map((s) => `<li><a href="${guideHref(s.slug)}">${esc(bySlug.get(s.slug).name)}</a>: ${esc(s.text)}</li>`).join('')}</ol>
    <div class="sg-grid sg-facts"><div class="sg-card"><h3>What you need</h3>${list(x.need)}</div><div class="sg-card"><h3>What you walk away with</h3>${list(x.get)}</div><div class="sg-card sg-limits"><h3>What it won't do</h3>${list(x.limits)}</div></div>
    <h3>Studios for this outcome</h3>`;
  return `<div class="sg" data-guide="outcomes">${topBar()}<main class="sg-wrap">
  <nav class="sg-crumbs" aria-label="Breadcrumb"><a href="/">Home</a> / <span aria-current="page">Outcomes</span></nav>
  <section class="sg-hero" style="grid-template-columns:1fr"><div>
    <span class="sg-eyebrow">Outcomes</span>
    <h1>Pick your outcome. <em>We'll show you the studio.</em></h1>
    <p class="sg-lead">${total} studios and ${featureTotal} features. Each outcome shows the steps, what you need, what you walk away with and what it won't do, with a full guide for every studio.</p>
    <div class="sg-cta"><a class="sg-btn primary" href="/studios/">Browse all studio guides</a><a class="sg-btn ghost" href="/demos/">Watch studio demos</a><a class="sg-btn ghost" href="/signup">Get started</a></div>
  </div></section>
  <nav class="sg-toc" aria-label="Outcomes"><strong>Outcomes</strong><ul>${goals.map((x) => `<li><a href="#${esc(x.id)}">${esc(x.title)}</a></li>`).join('')}</ul></nav>
  ${goals.map((x) => `<section class="sg-cat" id="${esc(x.id)}" aria-labelledby="${esc(x.id)}-h"><h2 id="${esc(x.id)}-h">${esc(x.title)}</h2><p class="sg-sub">${esc(x.promise)}</p>
    ${how(x)}
    <div class="sg-rel">${outcomeSlugs(x).map((slug) => bySlug.get(slug)).filter(Boolean).map(tile).join('')}</div></section>`).join('')}
  </main>${footer(total, groups)}</div>`;
}

/** Head metadata for the Outcomes page. */
export function outcomesHead(origin, goals, groups) {
  const o = String(origin || '').replace(/\/$/, '');
  const url = `${o}/outcomes/`;
  const bySlug = guidesBySlug(groups);
  const listed = [...new Set(goals.flatMap(outcomeSlugs))].map((slug) => bySlug.get(slug)).filter(Boolean);
  const description = `Pick what you want to get done, such as selling a product with video, building an AI influencer or directing a film, and open the right ${SITE_NAME} studio guide.`;
  return {
    title: `Pick your outcome: find the right AI studio | ${SITE_NAME}`,
    description,
    keywords: `ai video outcomes, choose an ai studio, ${SITE_NAME.toLowerCase()}`,
    canonical: url,
    image: `${o}/thumbnails/heroes/video.webp`,
    jsonLd: [
      { '@context': 'https://schema.org', '@type': 'CollectionPage', name: 'Pick your outcome', url, description, isPartOf: { '@type': 'WebSite', name: SITE_NAME, url: `${o}/` },
        mainEntity: { '@type': 'ItemList', itemListElement: listed.map((g, i) => ({ '@type': 'ListItem', position: i + 1, name: g.name, url: `${o}${guideHref(g.slug)}` })) } },
      { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: `${o}/` },
        { '@type': 'ListItem', position: 2, name: 'Outcomes', item: url }] },
    ],
  };
}

/** The <head> tags for guideHead() output, as an HTML string (build time). */
export function headTagsHtml(h) {
  return [
    `<title>${esc(h.title)}</title>`,
    `<meta name="description" content="${esc(h.description)}" />`,
    `<meta name="keywords" content="${esc(h.keywords)}" />`,
    `<link rel="canonical" href="${esc(h.canonical)}" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:site_name" content="${esc(SITE_NAME)}" />`,
    `<meta property="og:title" content="${esc(h.title)}" />`,
    `<meta property="og:description" content="${esc(h.description)}" />`,
    `<meta property="og:url" content="${esc(h.canonical)}" />`,
    `<meta property="og:image" content="${esc(h.image)}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${esc(h.title)}" />`,
    `<meta name="twitter:description" content="${esc(h.description)}" />`,
    `<meta name="twitter:image" content="${esc(h.image)}" />`,
    ...h.jsonLd.map((j) => `<script type="application/ld+json" data-guide-ld>${JSON.stringify(j).replace(/</g, '\\u003c')}</script>`),
  ].join('\n    ');
}
