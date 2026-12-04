// Partner program content for /partners/.
//
// PLACEHOLDERS: every link, date, rate, prize and figure here is a stand-in until the launch
// details are confirmed. Edit this file and the partner page picks it up.
//
// On purpose there is no product pricing anywhere in this file (no prices, plans, coupons or
// funnel price steps): the partners page talks about the partner program, not what customers pay.

export const PARTNER_LINKS = {
  affiliate: '#', // affiliate signup / network link
  doc: '#',       // partner (JV) document
  swipes: '#',    // email swipes
  creatives: '#', // banners and ad creatives
  samples: '#',   // demo clips folder
  bonuses: '#',   // bonus pages
  resources: '#', // promo resources hub
  support: '/support',
};

export const COMMISSION_RATE = '50%';
export const PRIZE_POOL = 10000;
export const CART_OPENS = '2026-12-19T11:00:00-05:00';

export const SCHEDULE = [
  { title: 'Pre-launch opens', start: '2026-12-16T11:00:00-05:00', end: '2026-12-19T11:00:00-05:00', label: 'Wed, Dec 16 · 11:00 AM ET', text: 'Share your link. Signups get free bonus credits and the 3-day warm-up begins.' },
  { title: 'Cart opens', start: '2026-12-19T11:00:00-05:00', end: '2026-12-19T12:00:00-05:00', label: 'Sat, Dec 19 · 11:00 AM ET', text: 'Doors open. Mail your list, post your link and watch the leaderboard.' },
  { title: 'Closing contest', start: '2026-12-22T12:00:00-05:00', end: '2026-12-23T23:59:00-05:00', label: 'Tue, Dec 22 · 12:00 PM ET', text: 'Final 36 hours. The closing contest opens and last-chance emails go out.' },
  { title: 'Cart closes', start: '2026-12-23T23:59:00-05:00', end: '2026-12-24T01:00:00-05:00', label: 'Wed, Dec 23 · 11:59 PM ET', text: 'The launch ends. Final standings are locked.' },
];

export const WHY = [
  { color: 'cyan', title: '"Video from one sentence" needs no explaining', text: 'Your audience gets the idea in seconds. No jargon, no tutorial before the pitch.', wide: true },
  { color: 'emerald', title: 'Real output beats big claims', text: 'Every clip, poster and demo in your kit comes from the studios themselves.', wide: true },
  { color: 'purple', title: 'Paid at every step', text: 'One front-end, every upgrade, one commission rate.' },
  { color: 'pink', title: 'We do the warming up', text: 'A 3-day email sequence, written and sent by us.' },
  { color: 'yellow', title: 'Clear payouts', text: "Paid on the network's schedule once the refund window closes." },
];

export const WARMUP = [
  { when: '3 days before', title: 'You share your link', text: 'Send your audience to a free bonus page tagged with your affiliate link. That is the only thing you do early.' },
  { when: 'Instantly', title: 'They claim free bonus credits', text: 'Every signup gets starter credits to try the studios, so your invitation feels like a gift and not a pitch.' },
  { when: '3 days', title: 'Three days of useful emails', text: 'Short tutorials and real examples show what SmartVideo AI makes. Value first, soft sell second.' },
  { when: 'Launch day', title: 'You mail. They are ready.', text: 'Your list already knows the product and wants it. That is when clicks turn into commissions.' },
];

export const PRIZES = [
  { label: 'Launch contest', amount: 6000, text: 'Top partners over the 5-day cart. Team entries welcome, no minimums.', main: true },
  { label: 'Pre-launch lead contest', amount: 1000, text: 'Paid for qualified leads during the 3-day pre-launch.' },
  { label: 'Closing contest', amount: 3000, text: 'Shared by the top partners in the final 36 hours.' },
];

export const TIERS = [
  { title: 'Pre-launch leads', color: 'cyan', note: 'Most qualified leads during the 3-day pre-launch.', rows: [['1st', 500], ['2nd', 300], ['3rd', 200]] },
  { title: 'Main contest', color: 'emerald', note: 'Most qualified sales across the 5-day cart.', rows: [['1st', 1300], ['2nd', 900], ['3rd', 600], ['4th', 400], ['5th', 300]] },
  { title: 'Speed milestones', color: 'purple', note: 'First partner to hit each number of sales.', rows: [['First to 25 sales', 150], ['First to 50 sales', 250], ['First to 100 sales', 600]] },
  { title: 'Team contest', color: 'pink', note: 'Partner up. Combined sales of two partners count.', rows: [['1st team', 700], ['2nd team', 300]] },
  { title: 'Bonus-page contest', color: 'yellow', note: 'Bundle your own extras with SmartVideo AI.', rows: [['Best bonus page', 300], ['Best bonus package', 200]] },
  { title: 'Closing contest', color: 'cyan', note: 'Most qualified sales in the final 36 hours.', rows: [['1st', 1500], ['2nd', 1000], ['3rd', 500]] },
];

// CONFIRM BEFORE PUBLISHING: from the SmartVideo Revolution JVZoo totals (May to Jul 2020).
export const TRACK_RECORD = [
  { value: 408740, prefix: '$', suffix: '', text: 'in sales on SmartVideo Revolution, May 2020.', color: 'cyan' },
  { value: 219436, prefix: '$', suffix: '', text: 'paid to partners, about 54% of every sale.', color: 'emerald' },
  { value: 55000, prefix: '$', suffix: '+', text: 'in contest prizes paid to affiliates.', color: 'purple' },
];

export const TERMS = [
  { color: 'emerald', title: 'Commission', text: '50% on the front-end and every upgrade. On recurring offers: 50% of the first payment, 30% of recurring payments. (Placeholder)' },
  { color: 'cyan', title: 'Cookie', text: '90 days. The partner who sends the click gets the sale. (Placeholder)' },
  { color: 'purple', title: 'Payouts', text: 'Paid by the affiliate network after the 30-day refund window closes. (Placeholder)' },
  { color: 'pink', title: 'Refunds', text: 'Commissions on refunded or charged-back sales are reversed.' },
  { color: 'yellow', title: 'Contest results', text: 'Judged on qualified sales at the end of each contest window. Ties split the prize. No minimums.' },
  { color: 'cyan', title: 'Partner training', text: 'Live walkthrough, assets tour and Q&A: Tue Dec 15, 1:00 PM ET. Replay posted. (Placeholder)' },
];

export const RULES = [
  'Disclose that you earn a commission.',
  'Never promise income or show results you cannot back up.',
  'No spam, and no trademark bidding on SmartVideo AI terms.',
  'Use the approved claims and banners in your kit.',
  'Review logins are personal: never share or post them.',
];

export const LEADERBOARD = [
  { who: 'Partner 01', sales: 214 }, { who: 'Partner 02', sales: 187 }, { who: 'Partner 03', sales: 163 },
  { who: 'Partner 04', sales: 129 }, { who: 'Partner 05', sales: 96 }, { who: 'Partner 06', sales: 71 },
];

export const KIT = [
  { link: 'doc', color: 'emerald', title: 'Partner doc', text: 'Rates, dates, rules and answers to the questions partners ask most, all in one place.' },
  { link: 'swipes', color: 'cyan', title: 'Email swipes', text: 'Subject lines and complete emails for pre-launch, launch day and the closing sprint.' },
  { link: 'creatives', color: 'purple', title: 'Banners', text: 'Ads and images in every size.' },
  { link: 'samples', color: 'pink', title: 'Demo clips', text: 'Short real outputs for posts and stories.' },
  { link: 'bonuses', color: 'yellow', title: 'Bonus pages', text: 'Free bonuses that make your link worth clicking.' },
  { link: 'resources', color: 'cyan', title: 'Brand and press resources', text: 'Logos, colors, product shots and approved descriptions, so everything you publish looks right.' },
];

export const SWIPES = [
  { phase: 'Pre-launch', count: 3, angle: 'Free bonus credits, what the studio makes and why it matters now.', color: 'cyan' },
  { phase: 'Launch day', count: 2, angle: 'The doors are open, and the launch bonus is waiting.', color: 'emerald' },
  { phase: 'Mid-cart', count: 2, angle: 'Proof, workflow demos and the objections people raise.', color: 'purple' },
  { phase: 'Upgrades', count: 2, angle: 'Stories for Pro Unlimited, Agency and Teams.', color: 'pink' },
  { phase: 'FAQ', count: 1, angle: 'The top questions answered in one email.', color: 'yellow' },
  { phase: 'Closing', count: 4, angle: 'Four last-call emails, each with a different angle: the deadline, the FAQ, regret and the final call.', color: 'cyan' },
];

export const FAQ = [
  ['How much do I earn?', '50% on the front-end and on every upgrade. Placeholder: replace with your real rate and payout schedule.'],
  ['When does the cart open?', 'See the calendar above. Pre-launch opens three days earlier so your list can be warmed up first.'],
  ['Do I need to write emails?', 'No. You get swipes, banners, demo clips and the 3-day warm-up sequence. Use them as they are or make them yours.'],
  ['How are contest winners chosen?', 'By affiliate sales inside each contest window. Placeholder: add your tie-break and refund rules.'],
  ['How long does my cookie last?', 'Placeholder: 90 days. The partner who sends the click gets the sale.'],
  ['When do I get paid?', 'Placeholder: paid by the affiliate network after the refund window closes.'],
  ['What can I say in my promotion?', 'Use the approved claims and banners in your kit, disclose that you earn a commission, and never promise income. No spam and no trademark bidding. Full rules are in the Partner terms section.'],
  ['Can I get review access?', 'Yes. Ask support for a personal review login. Logins are per partner and must never be shared or posted publicly.'],
  ['What is the bonus-page contest?', 'Build a page that bundles your own extras with SmartVideo AI. The best page and the best bonus package each win a prize. See the tiers above.'],
  ['Where do I sign up?', 'Use any "Get affiliate link" button on this page. Placeholder: point it at your affiliate network or partner form.'],
];

export const DISCLAIMER = 'Placeholder disclaimer. Replace with your earnings and results disclaimer. Commission rates, prizes and dates on this page are examples until confirmed. Past results do not guarantee future results.';
