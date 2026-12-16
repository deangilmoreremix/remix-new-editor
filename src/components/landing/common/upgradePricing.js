// Pricing and sign-off pop-up for the separately sold upgrades, opened from the studio demos.
// Each product lists every feature, the current price of each billing option and a Stripe checkout button.
// Checkout links are Stripe Payment Links. An option with no link set shows a disabled button, never a wrong price.
// Override a link at build time with VITE_CHECKOUT_<PRODUCT>_<OPTION> (e.g. VITE_CHECKOUT_SMART_WARMUP_YEARLY).

const env = (typeof import.meta !== 'undefined' && import.meta.env) || {};

const opt = (product, id, billing, label, price, period, extra = {}) => ({
  id, billing, label, price, period,
  ...extra,
  // A build-time VITE_CHECKOUT_<PRODUCT>_<OPTION> wins over the link written here.
  checkoutUrl: (env[`VITE_CHECKOUT_${product}_${id}`.toUpperCase().replace(/-/g, '_')] || extra.checkoutUrl || '').trim(),
});

// Every feature each product includes, grouped. Written to match the pricing pop-up in the OpenHiggsBolt app.
const FEATURES = {
  "go-viral": [
    {
      "group": "Find the right prompt",
      "items": [
        "Search",
        "Filters and sorting",
        "15 categories",
        "Trending, Categories and Providers rails",
        "Live counters and trending preview"
      ]
    },
    {
      "group": "Use a prompt",
      "items": [
        "Copy Prompt",
        "Create This Style",
        "Personalize This Demo",
        "View Full Prompt",
        "Source link",
        "Video preview and detail viewer"
      ]
    },
    {
      "group": "Stay in control",
      "items": [
        "Exclude Chinese toggle",
        "Export as JSON",
        "Automatic refresh",
        "Keyboard shortcuts",
        "Made for small screens"
      ]
    }
  ],
  "smart-warmup": [
    {
      "group": "Connect and warm up your mailboxes",
      "items": [
        "Connect mailboxes",
        "Invite client to connect",
        "Automatic warm-up",
        "Ramp configuration",
        "Sending window and days",
        "Where warm-up mail goes",
        "Domain checks"
      ]
    },
    {
      "group": "Run campaigns",
      "items": [
        "Campaigns and sequences",
        "Contacts",
        "Lead finder",
        "Templates and Forms"
      ]
    },
    {
      "group": "Handle replies and deals",
      "items": [
        "Inbox",
        "CRM",
        "Automations",
        "Integrations"
      ]
    },
    {
      "group": "Measure and protect deliverability",
      "items": [
        "Analytics",
        "Deliverability",
        "Placement tests",
        "Reports"
      ]
    },
    {
      "group": "Run it as a team",
      "items": [
        "Settings",
        "API keys",
        "Audit log",
        "Help"
      ]
    }
  ],
  "video-outreach": [
    {
      "group": "1. Record your video",
      "items": [
        "Recorder",
        "Camera effects",
        "Script and teleprompter",
        "Draw, spotlight and float controls",
        "Audio settings",
        "Browser check"
      ]
    },
    {
      "group": "2. Edit and polish",
      "items": [
        "Edit the video",
        "Captions and transcript",
        "Text, graphics and stickers",
        "B-roll and backgrounds",
        "Export presets"
      ]
    },
    {
      "group": "3. Your voice and greeting",
      "items": [
        "Clone your own voice",
        "Greeting with variables",
        "Output language",
        "Lip-sync the greeting",
        "Check the personal fields"
      ]
    },
    {
      "group": "4. The landing page",
      "items": [
        "Header and message",
        "33 landing page designs",
        "Booking button and calendar",
        "Free suggestions",
        "Button text test",
        "Talk live"
      ]
    },
    {
      "group": "5. Your prospects",
      "items": [
        "Import a CSV",
        "Check your list",
        "Check websites",
        "Research card",
        "Up to 500 contacts per campaign"
      ]
    },
    {
      "group": "6. Generate and share",
      "items": [
        "Generate campaign",
        "Email and thumbnails",
        "Share from your own mailbox",
        "Per-contact MP4 and QR code"
      ]
    },
    {
      "group": "7. See who watched",
      "items": [
        "Live alerts",
        "Who to follow up first",
        "Totals and watch depth",
        "Campaign history",
        "Needs attention and retries"
      ]
    }
  ],
  "smart-agent-sdr": [
    {
      "group": "Build your lead list",
      "items": [
        "Leads database",
        "Companies",
        "Tables and enrichment"
      ]
    },
    {
      "group": "Reach out on every channel",
      "items": [
        "Email campaigns",
        "LinkedIn campaigns",
        "WhatsApp campaigns",
        "Follow-up sequences",
        "Tasks"
      ]
    },
    {
      "group": "Reply and close",
      "items": [
        "Email inbox",
        "Action required queue",
        "Pipeline board",
        "Analytics"
      ]
    },
    {
      "group": "Set it up once",
      "items": [
        "Knowledge base",
        "Connect your mailboxes",
        "Private workspace",
        "SmartAgentSDR Help"
      ]
    }
  ],
  "ai-apps": [
    {
      "group": "The application collection",
      "items": [
        "Search and categories",
        "Try Live Demo",
        "Deployment Guide",
        "Source Code",
        "Deploy on Vercel"
      ]
    },
    {
      "group": "Included in both packages",
      "items": [
        "Every app in the reseller collection",
        "Complete source code for each app",
        "Setup documentation and the Deployment Center guide",
        "Shared Supabase setup and Vercel deployment flow",
        "Rebrand and set your own pricing"
      ]
    },
    {
      "group": "Added with Apps + Training",
      "items": [
        "Instructor-led training",
        "Guided implementation lessons",
        "Reseller Setup Walkthrough",
        "Launch workshops per app",
        "Deployment walkthroughs in the Academy"
      ]
    }
  ]
};

export const UPGRADE_PRODUCTS = [
  {
    id: 'go-viral',
    slugs: ['smart-video-viral', 'go-ai-viral'],
    name: 'GO-Viral & Smart Video Viral',
    tagline: 'The viral prompt feed. One payment, yours to keep.',
    options: [opt('GO_VIRAL', 'once', 'once', 'Lifetime access', 99, 'one time', { highlight: true, checkoutUrl: 'https://buy.stripe.com/cNibJ0fBagiI9qdgeQ5Rm1n' })],
    features: FEATURES['go-viral'],
  },
  {
    id: 'smart-warmup',
    slugs: ['smartwarmupai'],
    name: 'SmartWarmupAI',
    tagline: 'Warm up your mailboxes and land in the inbox.',
    options: [
      opt('SMART_WARMUP', 'yearly', 'yearly', 'Yearly', 499, '/year', { highlight: true, blurb: 'Save $1,049 a year vs monthly', checkoutUrl: 'https://buy.stripe.com/9B69AS0Gg3vWdGtfaM5Rm1o' }),
      opt('SMART_WARMUP', 'monthly', 'monthly', 'Monthly', 129, '/month', { checkoutUrl: 'https://buy.stripe.com/9B66oGagQ5E4fOBbYA5Rm1p' }),
    ],
    features: FEATURES['smart-warmup'],
  },
  {
    id: 'video-outreach',
    slugs: ['video-outreach'],
    name: 'Video Outreach',
    tagline: 'Personalized prospecting videos, from list to send.',
    options: [
      opt('VIDEO_OUTREACH', 'yearly', 'yearly', 'Yearly', 399, '/year', { highlight: true, blurb: 'Save $789 a year vs monthly', checkoutUrl: 'https://buy.stripe.com/6oU9AS9cM3vW1XLaUw5Rm1q' }),
      opt('VIDEO_OUTREACH', 'monthly', 'monthly', 'Monthly', 99, '/month', { checkoutUrl: 'https://buy.stripe.com/8x200iex6feE6e17Ik5Rm1r' }),
    ],
    features: FEATURES['video-outreach'],
  },
  {
    id: 'smart-agent-sdr',
    slugs: ['smartagentsdr'],
    name: 'SmartAgentSDR',
    tagline: 'Your AI sales rep, working your pipeline for you.',
    options: [
      opt('SMART_AGENT_SDR', 'yearly', 'yearly', 'Yearly', 499, '/year', { highlight: true, blurb: 'Save $1,889 a year vs monthly', checkoutUrl: 'https://buy.stripe.com/aFa6oGex64A09qd0fS5Rm1s' }),
      opt('SMART_AGENT_SDR', 'monthly', 'monthly', 'Monthly', 199, '/month', { checkoutUrl: 'https://buy.stripe.com/28EbJ060AeaAbylaUw5Rm1t' }),
    ],
    features: FEATURES['smart-agent-sdr'],
  },
  {
    id: 'ai-apps',
    slugs: ['apps'],
    name: 'SmartVideo GO AI Apps',
    tagline: 'The full app collection, source code included. Pay once, resell as your own.',
    options: [
      opt('AI_APPS', 'diy', 'once', 'DIY App Builder', 197, 'one time', { blurb: 'Build at your own pace', checkoutUrl: 'https://buy.stripe.com/3cI5kC74Ed6w8m95Ac5Rm0s' }),
      opt('AI_APPS', 'training', 'once', 'Apps + Training', 597, 'one time', {
        highlight: true, blurb: 'Most complete', checkoutUrl: 'https://buy.stripe.com/7sY00igFefeEdGt4w85Rm0r',
        extras: ['Instructor-led training', 'Guided implementation lessons', 'Deployment walkthroughs in the Academy'],
      }),
    ],
    features: FEATURES['ai-apps'],
  },
];

export const upgradeProductFor = (key) => (key ? UPGRADE_PRODUCTS.find((p) => p.id === key || p.slugs.includes(key)) : undefined);
export const formatUpgradePrice = (n) => `$${Number(n).toLocaleString('en-US')}`;

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const optionHtml = (o) => {
  const label = `Buy ${o.label} — ${formatUpgradePrice(o.price)}${o.billing === 'once' ? '' : o.period}`;
  const button = o.checkoutUrl
    ? `<a data-checkout="${esc(o.id)}" href="${esc(o.checkoutUrl)}" class="mt-4 block w-full rounded-xl bg-gradient-to-r from-cyan-400 to-purple-500 py-3 text-center text-sm font-bold text-black hover:opacity-90">${esc(label)}</a>`
    : `<button type="button" data-checkout="${esc(o.id)}" disabled class="mt-4 block w-full rounded-xl bg-white/10 py-3 text-sm font-bold text-white/50">Checkout opening soon</button>`;
  return `<div data-price="${esc(o.id)}" class="flex flex-col rounded-2xl border p-4 ${o.highlight ? 'border-cyan-400/50 bg-cyan-400/[0.06]' : 'border-white/10 bg-white/[0.03]'}">
      <div class="flex items-center justify-between gap-2"><h4 class="text-sm font-black uppercase tracking-widest text-white">${esc(o.label)}</h4>${o.blurb ? `<span class="rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-cyan-200">${esc(o.blurb)}</span>` : ''}</div>
      <p class="mt-2 text-3xl font-black text-white">${formatUpgradePrice(o.price)} <span class="text-sm font-semibold text-white/60">${esc(o.period)}</span></p>
      ${o.extras ? `<ul class="mt-2 space-y-1 text-xs text-white/70">${o.extras.map((f) => `<li>+ ${esc(f)}</li>`).join('')}</ul>` : ''}
      ${button}
    </div>`;
};

/** Opens the pricing pop-up for a product (id or studio slug). Returns the overlay element, or null for an unknown key. */
export function openUpgradePricing(key) {
  const p = upgradeProductFor(key);
  if (!p) return null;
  const prev = document.activeElement;
  const overlay = document.createElement('div');
  overlay.className = 'fixed inset-0 z-[300] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm';
  overlay.setAttribute('data-testid', 'upgrade-pricing-modal');
  const recurring = p.options.some((o) => o.billing !== 'once');
  overlay.innerHTML = `
    <div role="dialog" aria-modal="true" aria-label="${esc(p.name)} pricing" class="relative max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-white/10 bg-[#0a0a0a] p-6 shadow-2xl">
      <button type="button" data-close aria-label="Close" class="absolute right-3 top-3 flex h-8 w-8 items-center justify-center rounded-lg text-xl leading-none text-white/40 hover:bg-white/10 hover:text-white">&times;</button>
      <p class="text-xs font-bold uppercase tracking-[0.25em] text-cyan-300">Upgrade</p>
      <h2 class="mt-1 text-2xl font-black text-white">${esc(p.name)}</h2>
      <p class="mt-1 text-sm text-white/60">${esc(p.tagline)}</p>
      <div class="mt-5 grid gap-4 sm:grid-cols-2">
        ${p.features.map((g) => `<section aria-label="${esc(g.group)}"><h3 class="text-xs font-bold uppercase tracking-[0.2em] text-cyan-300">${esc(g.group)}</h3><ul class="mt-2 space-y-1.5">${g.items.map((f) => `<li class="flex items-start gap-2 text-sm text-white/80"><span class="text-cyan-300" aria-hidden="true">✓</span>${esc(f)}</li>`).join('')}</ul></section>`).join('')}
      </div>
      <div class="mt-6 grid gap-3 ${p.options.length > 1 ? 'sm:grid-cols-2' : ''}">${p.options.map(optionHtml).join('')}</div>
      <p class="mt-4 text-center text-xs text-white/40">Secure checkout by Stripe. ${recurring ? 'Subscriptions renew until you cancel; cancel any time.' : 'One payment, no renewals.'}</p>
    </div>`;
  const close = () => {
    document.removeEventListener('keydown', onKey);
    document.body.style.overflow = prevOverflow;
    overlay.remove();
    if (prev && prev.focus) prev.focus();
  };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  const prevOverflow = document.body.style.overflow;
  document.body.style.overflow = 'hidden';
  overlay.addEventListener('click', (e) => { if (e.target === overlay || e.target.closest('[data-close]')) close(); });
  document.addEventListener('keydown', onKey);
  document.body.appendChild(overlay);
  overlay.querySelector('[data-close]').focus();
  return overlay;
}


const priceLine = (o) => `${formatUpgradePrice(o.price)}${o.billing === 'once' ? ' one time' : o.period}`;

/** Short "from $X" text for a product's CTA card, e.g. "$499/year or $129/month". */
export const upgradePriceSummary = (p) => p.options.map(priceLine).join(' or ');

const seenKey = (id) => `offer-exit-seen:${id}`;
const seen = (id) => { try { return sessionStorage.getItem(seenKey(id)) === '1'; } catch { return false; } };
const markSeen = (id) => { try { sessionStorage.setItem(seenKey(id), '1'); } catch { /* private mode: show again is fine */ } };

/** Exit-intent offer for a product, in the Cyber Week layout: every feature on the left, price and buy buttons on the right. */
export function openUpgradeExitOffer(key) {
  const p = upgradeProductFor(key);
  if (!p) return null;
  markSeen(p.id);
  const prev = document.activeElement;
  const overlay = document.createElement('div');
  overlay.className = 'fixed inset-0 z-[310] flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm';
  overlay.setAttribute('data-testid', 'upgrade-exit-popup');
  overlay.innerHTML = `
    <div role="dialog" aria-modal="true" aria-label="Before you go: ${esc(p.name)}" class="relative grid max-h-[92vh] w-full max-w-4xl overflow-y-auto rounded-2xl border border-cyan-400/30 bg-[#0a0a0a] shadow-2xl md:grid-cols-[1.1fr_1fr]">
      <button type="button" data-close aria-label="Close" class="absolute right-3 top-3 z-10 flex h-8 w-8 items-center justify-center rounded-lg text-xl leading-none text-white/40 hover:bg-white/10 hover:text-white">&times;</button>
      <div class="bg-gradient-to-br from-cyan-400/10 to-purple-500/10 p-6">
        <p class="text-xs font-bold uppercase tracking-[0.25em] text-cyan-300">Before you go</p>
        <h2 class="mt-1 text-2xl font-black text-white">${esc(p.name)}</h2>
        <p class="mt-1 text-sm text-white/70">${esc(p.tagline)}</p>
        <div class="mt-4 space-y-3">${p.features.map((g) => `<section aria-label="${esc(g.group)}"><h3 class="text-xs font-bold uppercase tracking-[0.2em] text-cyan-300">${esc(g.group)}</h3><ul class="mt-1.5 space-y-1">${g.items.map((f) => `<li class="flex items-start gap-2 text-sm text-white/80"><span class="text-cyan-300" aria-hidden="true">✓</span>${esc(f)}</li>`).join('')}</ul></section>`).join('')}</div>
      </div>
      <div class="flex flex-col justify-center gap-3 p-6">
        <p class="text-xs font-bold uppercase tracking-[0.25em] text-white/50">Your price</p>
        ${p.options.map(optionHtml).join('')}
        <p class="text-center text-xs text-white/40">Secure checkout by Stripe.</p>
        <button type="button" data-close class="text-center text-sm text-white/50 underline hover:text-white">No thanks, maybe later</button>
      </div>
    </div>`;
  const prevOverflow = document.body.style.overflow;
  const close = () => {
    document.removeEventListener('keydown', onKey);
    document.body.style.overflow = prevOverflow;
    overlay.remove();
    if (prev && prev.focus) prev.focus();
  };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  document.body.style.overflow = 'hidden';
  overlay.addEventListener('click', (e) => { if (e.target === overlay || e.target.closest('[data-close]')) close(); });
  document.addEventListener('keydown', onKey);
  document.body.appendChild(overlay);
  overlay.querySelector('[data-close]').focus();
  return overlay;
}

/**
 * Opens the exit offer once per session per product when the mouse leaves through the top of the window
 * (after `minMs` on the page), or when a touch device's tab has been hidden for `hiddenMs`.
 * `getKey()` returns the product the visitor is looking at now, or a falsy value. Returns a stop function.
 */
export function watchUpgradeExit(getKey, { minMs = 4000, hiddenMs = 60000 } = {}) {
  const t0 = Date.now();
  let hiddenAt = 0;
  const fire = () => {
    const p = upgradeProductFor(getKey());
    if (!p || seen(p.id) || document.querySelector('[data-testid="upgrade-pricing-modal"], [data-testid="upgrade-exit-popup"]')) return;
    openUpgradeExitOffer(p.id);
  };
  const onOut = (e) => { if (!e.relatedTarget && e.clientY <= 0 && Date.now() - t0 >= minMs) fire(); };
  const onVis = () => {
    if (document.visibilityState === 'hidden') { hiddenAt = Date.now(); return; }
    if (hiddenAt && Date.now() - hiddenAt >= hiddenMs && window.matchMedia && window.matchMedia('(pointer: coarse)').matches) fire();
    hiddenAt = 0;
  };
  document.addEventListener('mouseout', onOut);
  document.addEventListener('visibilitychange', onVis);
  return () => { document.removeEventListener('mouseout', onOut); document.removeEventListener('visibilitychange', onVis); };
}
