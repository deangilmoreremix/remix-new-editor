// Partner program sections for /partners/, styled like the homepage sections they sit between:
// #020205 background, cyan pill eyebrow, font-black headline with an italic cyan accent, white/5
// cards. Content comes from partnersData.js; prices come from /launch/config.js (window.LAUNCH).

import {
  PARTNER_LINKS, COMMISSION_RATE, PRIZE_POOL, CART_OPENS, SCHEDULE, WHY, WARMUP, PRIZES, TIERS,
  TERMS, RULES, KIT, SWIPES, FAQ, DISCLAIMER,
} from './partnersData.js';

// Full class strings, so Tailwind finds them when it scans this file.
const TONE = {
  cyan: { text: 'text-cyan-400', dot: 'bg-cyan-400', soft: 'bg-cyan-400/10', border: 'border-cyan-400/30', hover: 'hover:border-cyan-400/50' },
  emerald: { text: 'text-emerald-400', dot: 'bg-emerald-400', soft: 'bg-emerald-400/10', border: 'border-emerald-400/30', hover: 'hover:border-emerald-400/50' },
  purple: { text: 'text-purple-400', dot: 'bg-purple-400', soft: 'bg-purple-400/10', border: 'border-purple-400/30', hover: 'hover:border-purple-400/50' },
  pink: { text: 'text-pink-400', dot: 'bg-pink-400', soft: 'bg-pink-400/10', border: 'border-pink-400/30', hover: 'hover:border-pink-400/50' },
  yellow: { text: 'text-yellow-400', dot: 'bg-yellow-400', soft: 'bg-yellow-400/10', border: 'border-yellow-400/30', hover: 'hover:border-yellow-400/50' },
};

const money = (n) => `$${Math.round(n).toLocaleString('en-US')}`;

export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const isRealLink = (href) => Boolean(href) && href !== '#';

/** Where "Become a partner" goes: the affiliate signup once it exists, otherwise the join section. */
export function goToSignup() {
  if (isRealLink(PARTNER_LINKS.affiliate)) {
    window.location.href = PARTNER_LINKS.affiliate;
    return;
  }
  const join = document.getElementById('partner-join');
  if (join) {
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    join.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
  }
}

function heading({ eyebrow, title, accent, subtitle, id }) {
  return `
    <div class="text-center mx-auto max-w-3xl mb-14">
      <div class="mb-5 inline-flex items-center gap-2 rounded-full border border-cyan-400/25 bg-cyan-400/[0.07] px-4 py-1.5">
        <span class="h-1.5 w-1.5 rounded-full bg-cyan-400"></span>
        <span class="text-xs font-semibold uppercase tracking-[0.16em] text-cyan-300">${escapeHtml(eyebrow)}</span>
      </div>
      <h2 id="${id}" class="text-3xl md:text-4xl lg:text-5xl font-black leading-[1.08] tracking-tight text-white">
        ${escapeHtml(title)}${accent ? ` <span class="italic text-cyan-400">${escapeHtml(accent)}</span>` : ''}
      </h2>
      ${subtitle ? `<p class="mt-5 text-base md:text-lg leading-relaxed text-gray-400">${escapeHtml(subtitle)}</p>` : ''}
    </div>`;
}

function shell(id, labelId, inner, { alt = false, width = 'max-w-6xl' } = {}) {
  const section = document.createElement('section');
  section.id = id;
  section.className = `py-20 px-4 ${alt ? 'bg-[#05070b]' : 'bg-[#020205]'} scroll-mt-28`;
  section.setAttribute('aria-labelledby', labelId);
  section.innerHTML = `<div class="container mx-auto ${width}">${inner}</div>`;
  return section;
}

function card(tone, inner, extra = '', tag = 'div') {
  const t = TONE[tone] || TONE.cyan;
  return `<${tag} class="rounded-2xl border border-white/10 bg-white/5 p-6 transition-colors duration-300 ${t.hover} ${extra}">${inner}</${tag}>`;
}

function dotTitle(tone, title) {
  const t = TONE[tone] || TONE.cyan;
  return `<div class="flex items-center gap-2.5 mb-3"><span class="h-2 w-2 shrink-0 rounded-full ${t.dot}"></span><h3 class="text-lg font-bold text-white">${escapeHtml(title)}</h3></div>`;
}

function linkButton(label, href, primary = true) {
  const real = isRealLink(href);
  const cls = primary
    ? 'bg-gradient-to-r from-cyan-400 to-cyan-300 text-[#020205] shadow-2xl shadow-cyan-400/30 hover:from-cyan-300 hover:to-cyan-200'
    : 'border-2 border-white/30 text-white hover:border-cyan-400 hover:text-cyan-400';
  return `<a ${real ? `href="${escapeHtml(href)}" target="_blank" rel="noopener"` : 'href="#partner-join" data-partner-signup'} class="inline-flex items-center justify-center px-8 py-4 font-bold text-lg rounded-lg transition-all duration-300 ${cls}">${escapeHtml(label)}</a>`;
}

function wireSignupLinks(section) {
  section.querySelectorAll('[data-partner-signup]').forEach((a) => {
    a.addEventListener('click', (e) => { e.preventDefault(); goToSignup(); });
  });
}

/** Thin bar above the header: launch status and the signup link. */
export function PartnerLaunchBar() {
  const bar = document.createElement('div');
  bar.className = 'w-full bg-gradient-to-r from-cyan-400/15 via-emerald-400/10 to-purple-400/15 border-b border-white/10 px-4 py-2 text-center text-sm text-gray-200';
  const date = new Date(CART_OPENS).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'America/New_York' });
  bar.innerHTML = `<b class="text-cyan-300">Partner launch</b> · cart opens ${escapeHtml(date)} <a href="#partner-join" data-partner-signup class="ml-2 font-semibold text-cyan-300 underline decoration-cyan-300/40 underline-offset-4 hover:text-cyan-200">Get your link →</a>`;
  wireSignupLinks(bar);
  return bar;
}

export function WhySection() {
  const cards = WHY.map((w) => card(w.color, `${dotTitle(w.color, w.title)}<p class="text-gray-400 leading-relaxed">${escapeHtml(w.text)}</p>`, w.wide ? 'md:col-span-3' : 'md:col-span-2')).join('');
  return shell('partner-why', 'partner-why-heading', `
    ${heading({ eyebrow: 'Why partners say yes', title: 'An easy story to tell,', accent: 'and proof you can show.', id: 'partner-why-heading' })}
    <div class="grid grid-cols-1 md:grid-cols-6 gap-6">${cards}</div>`);
}

export function BriefVideoSection() {
  const section = shell('partner-brief', 'partner-brief-heading', `
    ${heading({ eyebrow: 'Partner brief', title: 'The two-minute', accent: 'partner brief.', subtitle: 'What SmartVideo AI is, who buys it, and how the launch works, in one short walkthrough.', id: 'partner-brief-heading' })}
    <button type="button" data-brief-play class="group relative block w-full max-w-4xl mx-auto aspect-video overflow-hidden rounded-2xl border border-white/10 bg-cover bg-center focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70" style="background-image:url(/thumbnails/studios/video.webp)" aria-label="Play the partner brief video">
      <span class="absolute inset-0 bg-[#020205]/40 transition-colors group-hover:bg-[#020205]/25"></span>
      <span class="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 flex h-20 w-20 items-center justify-center rounded-full bg-cyan-400 text-[#020205] shadow-2xl shadow-cyan-400/40 transition-transform group-hover:scale-110">
        <svg class="ml-1 h-8 w-8" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>
      </span>
      <span class="absolute bottom-4 left-4 rounded-md bg-black/60 px-2.5 py-1 text-xs font-semibold text-white">Partner brief · 2:00</span>
    </button>`, { alt: true });
  const play = section.querySelector('[data-brief-play]');
  play.addEventListener('click', () => {
    const video = document.createElement('video');
    video.src = '/landing-videos/a-hero-loop.mp4';
    video.controls = true;
    video.autoplay = true;
    video.playsInline = true;
    video.setAttribute('aria-label', 'Partner brief video');
    video.className = 'block w-full max-w-4xl mx-auto aspect-video rounded-2xl border border-white/10 bg-black';
    play.replaceWith(video);
  });
  return section;
}

export function WarmupSection() {
  const steps = WARMUP.map((s, i) => card('cyan', `
    <div class="flex items-center gap-3 mb-4">
      <span class="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-cyan-400/20 text-lg font-black text-cyan-400" aria-hidden="true">${i + 1}</span>
      <span class="text-xs font-semibold uppercase tracking-[0.14em] text-emerald-300">${escapeHtml(s.when)}</span>
    </div>
    <h3 class="text-lg font-bold text-white mb-2">${escapeHtml(s.title)}</h3>
    <p class="text-gray-400 leading-relaxed">${escapeHtml(s.text)}</p>`, '', 'li')).join('');
  return shell('partner-warmup', 'partner-warmup-heading', `
    ${heading({ eyebrow: 'Done for you', title: 'We warm up your audience', accent: "so you don't have to.", subtitle: 'A launch email lands better when your list already knows the product. So we open three days early and do the groundwork.', id: 'partner-warmup-heading' })}
    <ol class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 list-none p-0">${steps}</ol>`, { alt: true });
}

export function CalendarSection() {
  const events = SCHEDULE.map((s) => `
    <li class="relative pl-8 pb-8 last:pb-0">
      <span class="absolute left-0 top-1.5 h-3 w-3 rounded-full border-2 border-cyan-400 bg-[#020205]"></span>
      <span class="absolute left-[5px] top-5 bottom-0 w-px bg-white/10" aria-hidden="true"></span>
      <div class="flex flex-wrap items-center gap-2 mb-1">
        <h3 class="text-lg font-bold text-white">${escapeHtml(s.title)}</h3>
        <span data-status class="rounded-full border border-white/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.12em] text-gray-400"></span>
      </div>
      <div class="text-sm font-semibold text-cyan-300 mb-1">${escapeHtml(s.label)}</div>
      <p class="text-gray-400">${escapeHtml(s.text)}</p>
    </li>`).join('');
  const cell = (u, label) => `<div class="rounded-xl border border-white/10 bg-white/5 py-3"><b data-u="${u}" class="block text-3xl md:text-4xl font-black tabular-nums text-white">00</b><span class="text-xs uppercase tracking-[0.14em] text-gray-500">${label}</span></div>`;
  const section = shell('partner-dates', 'partner-dates-heading', `
    ${heading({ eyebrow: 'The calendar', title: 'Mark four dates,', accent: 'and we handle the rest.', id: 'partner-dates-heading' })}
    <div class="grid grid-cols-1 lg:grid-cols-[1.3fr_1fr] gap-10 items-start">
      <ol class="list-none p-0">${events}</ol>
      <aside class="rounded-2xl border border-cyan-400/30 bg-gradient-to-br from-cyan-400/10 via-emerald-400/5 to-purple-400/10 p-6 md:p-8 text-center" aria-label="Countdown">
        <h3 class="text-xl font-bold text-white mb-5">Cart opens in</h3>
        <div class="grid grid-cols-4 gap-2 mb-6" role="timer" aria-label="Time until the cart opens">${cell('d', 'days')}${cell('h', 'hrs')}${cell('m', 'min')}${cell('s', 'sec')}</div>
        <div class="flex flex-col gap-3">
          <button type="button" data-ics class="px-6 py-3 border-2 border-white/30 text-white font-bold rounded-lg hover:border-cyan-400 hover:text-cyan-400 transition-all duration-300">Add all dates to my calendar</button>
          ${linkButton('Get my affiliate link', PARTNER_LINKS.affiliate).replace('px-8 py-4', 'px-6 py-3').replace('text-lg', 'text-base')}
        </div>
      </aside>
    </div>`);
  wireSignupLinks(section);

  const cells = {};
  section.querySelectorAll('[data-u]').forEach((b) => { cells[b.dataset.u] = b; });
  const statuses = Array.from(section.querySelectorAll('[data-status]'));
  const target = new Date(CART_OPENS);
  const pad = (n) => String(n).padStart(2, '0');
  const tick = () => {
    const s = Math.floor(Math.max(0, target - Date.now()) / 1000);
    cells.d.textContent = pad(Math.floor(s / 86400));
    cells.h.textContent = pad(Math.floor((s % 86400) / 3600));
    cells.m.textContent = pad(Math.floor((s % 3600) / 60));
    cells.s.textContent = pad(s % 60);
    const now = Date.now();
    SCHEDULE.forEach((it, i) => {
      const state = now < new Date(it.start) ? 'Upcoming' : now < new Date(it.end) ? 'Live now' : 'Done';
      const el = statuses[i];
      if (el.textContent !== state) {
        el.textContent = state;
        el.classList.toggle('text-emerald-300', state === 'Live now');
        el.classList.toggle('border-emerald-400/50', state === 'Live now');
      }
    });
  };
  tick();
  setInterval(tick, 1000);

  section.querySelector('[data-ics]').addEventListener('click', () => {
    const f = (d) => new Date(d).toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
    const out = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//SmartVideo AI//Partners//EN'];
    SCHEDULE.forEach((s, i) => {
      out.push('BEGIN:VEVENT', `UID:smartvideo-partners-${i}@smartvid.app`, `DTSTAMP:${f(new Date())}`, `DTSTART:${f(s.start)}`, `DTEND:${f(s.end)}`, `SUMMARY:SmartVideo AI: ${s.title}`, 'END:VEVENT');
    });
    out.push('END:VCALENDAR');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([out.join('\r\n')], { type: 'text/calendar' }));
    a.download = 'smartvideo-partner-launch.ics';
    document.body.appendChild(a);
    a.click();
    a.remove();
  });
  return section;
}

export function PrizesSection() {
  const prizes = PRIZES.map((p) => card(p.main ? 'emerald' : 'cyan', `
    <div class="text-xs font-semibold uppercase tracking-[0.14em] text-gray-400 mb-2">${escapeHtml(p.label)}</div>
    <div class="${p.main ? 'text-5xl md:text-6xl text-emerald-400' : 'text-4xl text-cyan-400'} font-black tracking-tight mb-3">${money(p.amount)}</div>
    <p class="text-gray-400 leading-relaxed">${escapeHtml(p.text)}</p>`, p.main ? 'md:row-span-2 md:p-10 border-emerald-400/30 bg-gradient-to-br from-emerald-400/10 to-cyan-400/5' : '')).join('');
  const tiers = TIERS.map((tier) => {
    const t = TONE[tier.color];
    const total = tier.rows.reduce((sum, [, amount]) => sum + amount, 0);
    const rows = tier.rows.map(([place, amount]) => `<li class="flex justify-between gap-3 border-t border-white/5 py-2 text-sm"><span class="text-gray-300">${escapeHtml(place)}</span><b class="text-white tabular-nums">${money(amount)}</b></li>`).join('');
    return card(tier.color, `
      <div class="flex items-baseline justify-between gap-3 mb-1"><h4 class="text-lg font-bold text-white">${escapeHtml(tier.title)}</h4><span class="font-black ${t.text} tabular-nums">${money(total)}</span></div>
      <p class="text-sm text-gray-400 mb-3">${escapeHtml(tier.note)}</p>
      <ul class="list-none p-0">${rows}</ul>`);
  }).join('');
  return shell('partner-prizes', 'partner-prizes-heading', `
    ${heading({ eyebrow: 'Launch prizes', title: `A ${money(PRIZE_POOL)} prize pool,`, accent: 'on top of your commissions.', subtitle: `Your ${COMMISSION_RATE} commission is yours either way. These are the extras for the partners who go furthest.`, id: 'partner-prizes-heading' })}
    <div class="grid grid-cols-1 md:grid-cols-2 gap-6">${prizes}</div>
    <h3 class="mt-16 mb-3 text-center text-2xl md:text-3xl font-black text-white">Tier by tier, <span class="italic text-cyan-400">it adds up.</span></h3>
    <p class="mb-10 text-center text-gray-400">Six contests, no minimums. Winners are decided on qualified sales: not refunded, not charged back.</p>
    <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">${tiers}</div>`);
}

export function TermsSection() {
  const terms = TERMS.map((t) => card(t.color, `${dotTitle(t.color, t.title)}<p class="text-gray-400 leading-relaxed">${escapeHtml(t.text)}</p>`)).join('');
  const rules = RULES.map((r) => `<li class="flex gap-3 text-gray-300"><span class="text-emerald-400" aria-hidden="true">✓</span><span>${escapeHtml(r)}</span></li>`).join('');
  return shell('partner-terms', 'partner-terms-heading', `
    ${heading({ eyebrow: 'Partner terms', title: 'The fine print,', accent: 'up front.', subtitle: 'Commission, cookie, payouts and promotion rules in plain words.', id: 'partner-terms-heading' })}
    <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">${terms}</div>
    <div class="mt-8 rounded-2xl border border-emerald-400/30 bg-emerald-400/[0.06] p-6 md:p-8">
      <h3 class="text-lg font-bold text-white mb-4">Promotion rules</h3>
      <ul class="list-none p-0 grid grid-cols-1 md:grid-cols-2 gap-3">${rules}</ul>
    </div>`);
}

export function KitSection() {
  const kit = KIT.map((k) => {
    const href = PARTNER_LINKS[k.link];
    const inner = `${dotTitle(k.color, k.title)}<p class="text-gray-400 leading-relaxed">${escapeHtml(k.text)}</p>`;
    return isRealLink(href)
      ? `<a href="${escapeHtml(href)}" target="_blank" rel="noopener" class="block">${card(k.color, inner, 'h-full')}</a>`
      : card(k.color, inner);
  }).join('');
  const swipes = SWIPES.map((s) => {
    const t = TONE[s.color];
    return card(s.color, `
      <div class="flex items-baseline justify-between gap-3 mb-2"><h4 class="text-lg font-bold text-white">${escapeHtml(s.phase)}</h4><span class="text-sm font-bold ${t.text}">${s.count} ${s.count === 1 ? 'email' : 'emails'}</span></div>
      <p class="text-gray-400 leading-relaxed">${escapeHtml(s.angle)}</p>`);
  }).join('');
  return shell('partner-kit', 'partner-kit-heading', `
    ${heading({ eyebrow: 'Your kit', title: 'Everything you need', accent: 'to start promoting.', id: 'partner-kit-heading' })}
    <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">${kit}</div>
    <h3 class="mt-16 mb-3 text-center text-2xl md:text-3xl font-black text-white">Swipes, <span class="italic text-cyan-400">phase by phase.</span></h3>
    <p class="mb-10 text-center text-gray-400">Complete emails for every stage, each with subject lines. Closing emails go out at set hours before the cart shuts.</p>
    <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">${swipes}</div>`, { alt: true });
}

export function FaqSection() {
  const items = FAQ.map(([q, a], i) => `
    <details class="group rounded-xl border border-white/10 bg-white/5 px-5 py-4 open:border-cyan-400/40" ${i === 0 ? 'open' : ''}>
      <summary class="flex cursor-pointer list-none items-center justify-between gap-4 font-bold text-white">${escapeHtml(q)}<span class="text-xl text-cyan-400 transition-transform group-open:rotate-45" aria-hidden="true">+</span></summary>
      <p class="mt-3 text-gray-400 leading-relaxed">${escapeHtml(a)}</p>
    </details>`).join('');
  return shell('partner-faq', 'partner-faq-heading', `
    ${heading({ eyebrow: 'FAQ', title: 'Questions', accent: 'partners ask.', subtitle: 'Something missing? Reach the partner team through support.', id: 'partner-faq-heading' })}
    <div class="flex flex-col gap-3">${items}</div>`, { width: 'max-w-3xl' });
}

/** The homepage's final CTA card, rebuilt as the partner join section (no price, no checkout). */
export function PartnerJoinSection() {
  const section = document.createElement('section');
  section.id = 'partner-join';
  section.className = 'py-20 px-4 bg-[#020205] scroll-mt-28';
  section.setAttribute('aria-labelledby', 'partner-join-heading');
  section.innerHTML = `
    <div class="container mx-auto max-w-4xl text-center">
      <div class="bg-gradient-to-br from-cyan-400/10 via-emerald-400/10 to-purple-400/10 border border-cyan-400/30 rounded-3xl p-10 md:p-16 shadow-2xl hover:shadow-cyan-400/20 transition-shadow duration-500">
        <div class="mb-6 inline-flex items-center gap-2 rounded-full border border-emerald-400/30 bg-emerald-400/[0.08] px-4 py-1.5">
          <span class="h-1.5 w-1.5 rounded-full bg-emerald-400"></span>
          <span class="text-xs font-semibold uppercase tracking-[0.16em] text-emerald-300">Ready when you are</span>
        </div>
        <h2 id="partner-join-heading" class="text-4xl md:text-5xl lg:text-6xl font-black text-white mb-6">
          Your audience wants video. <span class="text-cyan-400 italic">Give them the studio.</span>
        </h2>
        <p class="text-xl text-gray-300 mb-8 max-w-2xl mx-auto">
          Earn ${escapeHtml(COMMISSION_RATE)} on every sale you send, compete for the ${money(PRIZE_POOL)} prize pool, and promote with a kit that is ready to go.
        </p>
        <div class="flex flex-col sm:flex-row gap-4 justify-center mb-6">
          ${linkButton('Get affiliate link', PARTNER_LINKS.affiliate)}
          ${linkButton('Read the partner doc', PARTNER_LINKS.doc, false)}
        </div>
        <p class="text-sm text-gray-400">Free to join · Paid after the refund window · Swipes and banners included</p>
        <div class="border-t border-white/10 mt-10 pt-8">
          <div class="flex flex-wrap justify-center gap-6 text-sm text-gray-400">
            <a href="https://smartvid.app/" class="hover:text-cyan-400 hover:underline transition-colors duration-200">SmartVideo AI home</a>
            <a href="https://smartvid.app/apps" class="hover:text-cyan-400 hover:underline transition-colors duration-200">Explore All Apps</a>
            <a href="https://smartvid.app/studios/" class="hover:text-cyan-400 hover:underline transition-colors duration-200">Studio Feature Guides</a>
            <a href="${escapeHtml(PARTNER_LINKS.support)}" class="hover:text-cyan-400 hover:underline transition-colors duration-200">Support</a>
          </div>
          <p class="text-xs text-gray-500 mt-4 max-w-2xl mx-auto">${escapeHtml(DISCLAIMER)}</p>
          <div class="text-xs text-gray-500 mt-2">© 2026 Smart Video AI Studio.</div>
        </div>
      </div>
    </div>`;
  // While the signup link is a placeholder, these buttons point at this section itself.
  section.querySelectorAll('[data-partner-signup]').forEach((a) => {
    a.addEventListener('click', (e) => e.preventDefault());
  });
  return section;
}

/** Launch prices, coupon, funnel ladder and a commission estimator. Everything is read from
 * /launch/config.js (window.LAUNCH), so it always matches the sales pages. */
export function PricingSection() {
  const L = window.LAUNCH;
  const section = shell('partner-pricing', 'partner-pricing-heading', '', { alt: true });
  section.setAttribute('data-keep-prices', '');
  if (!L || !L.prices || !L.products) {
    section.hidden = true; // config.js missing: show nothing rather than wrong numbers
    return section;
  }
  const rate = parseInt(COMMISSION_RATE, 10) / 100;
  const earn = (n) => `$${n.toLocaleString('en-US', { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 })}`;
  const names = { fe: 'Front-end', pro: 'Upgrade 1', max: 'Upgrade 2', agency: 'Upgrade 3', teams: 'Upgrade 4' };
  const tones = ['cyan', 'emerald', 'purple', 'pink', 'yellow'];
  const ladder = L.products.map((p, i) => card(tones[i % tones.length], `
    <div class="text-xs font-semibold uppercase tracking-[0.14em] text-gray-400 mb-2">${escapeHtml(names[p.key] || '')}</div>
    <h4 class="text-lg font-bold text-white mb-1">${escapeHtml(p.name)}</h4>
    <div class="text-3xl font-black ${TONE[tones[i % tones.length]].text} tabular-nums">${money(L.prices[p.key] ?? p.worth)}</div>
    <p class="mt-2 text-sm text-gray-400">You earn <b class="text-white">${earn((L.prices[p.key] ?? p.worth) * rate)}</b> per sale</p>`)).join('');
  const maxAov = Math.max(L.prices.bundle || 0, ...L.products.map((p) => L.prices[p.key] || 0));
  const defAov = L.prices.fe || 47;
  const coupon = L.coupon ? `<p class="mt-8 text-center text-gray-300">Launch coupon: <code class="rounded bg-white/10 px-2 py-1 font-bold text-cyan-300">${escapeHtml(L.coupon.code)}</code> <span class="text-gray-400">(${escapeHtml(L.coupon.label)})</span></p>` : '';
  section.querySelector('.container').innerHTML = `
    ${heading({ eyebrow: 'Launch pricing', title: 'What your audience pays,', accent: 'what you earn.', subtitle: `${COMMISSION_RATE} of every step of the funnel. These numbers come straight from the sales pages.`, id: 'partner-pricing-heading' })}
    <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">${ladder}</div>
    ${coupon}
    <div class="mt-14 mx-auto max-w-3xl rounded-2xl border border-white/10 bg-white/5 p-6 md:p-8">
      <h3 class="text-2xl font-black text-white mb-1">Estimate your commission</h3>
      <p class="text-sm text-gray-400 mb-6">An illustration only, not a promise of results.</p>
      <label class="block text-sm text-gray-300 mb-1" for="est-customers">Buyers you send: <b id="est-customers-v" class="text-white">100</b></label>
      <input id="est-customers" type="range" min="1" max="1000" value="100" class="w-full mb-5 accent-cyan-400">
      <label class="block text-sm text-gray-300 mb-1" for="est-aov">Average order: <b id="est-aov-v" class="text-white">${money(defAov)}</b></label>
      <input id="est-aov" type="range" min="1" max="${Math.round(maxAov)}" value="${Math.round(defAov)}" class="w-full mb-6 accent-cyan-400">
      <div class="text-center"><div class="text-xs uppercase tracking-[0.14em] text-gray-400">At ${escapeHtml(COMMISSION_RATE)} commission</div>
      <output id="est-total" class="block text-4xl md:text-5xl font-black text-emerald-400 tabular-nums" aria-live="polite"></output></div>
    </div>`;
  const cust = section.querySelector('#est-customers');
  const aov = section.querySelector('#est-aov');
  const update = () => {
    section.querySelector('#est-customers-v').textContent = cust.value;
    section.querySelector('#est-aov-v').textContent = money(+aov.value);
    section.querySelector('#est-total').textContent = money(+cust.value * +aov.value * rate);
  };
  cust.addEventListener('input', update);
  aov.addEventListener('input', update);
  update();
  return section;
}
