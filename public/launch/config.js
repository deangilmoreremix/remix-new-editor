/* SmartVideo AI launch funnel: shared config.
   Every price, link, date and code used by ALL launch pages lives here, so the pages can never
   disagree with each other. All values are PLACEHOLDERS until you replace them. */
window.LAUNCH = {
  draft: true,                       // shows a "draft layout" note in the footer; set false when content is final
  brand: 'SmartVideo AI',
  closes: '2026-12-23T23:59:00-05:00', // cart close, drives every countdown (matches the partners page)
  guaranteeDays: 14,
  coupon: { code: 'SMART50', label: '$50 OFF' },
  prices: { fe: 47, feWas: 97, pro: 67, max: 67, agency: 67, teams: 47, bundle: 147, payment: 59, payments: 3 },
  // Checkout links: replace '#' with your JVZoo / PayKickstart / cart URLs.
  links: {
    buyFe: '#', buyPro: '#', buyMax: '#', buyAgency: '#', buyTeams: '#', buyBundle: '#', buyBundleSplit: '#',
    support: '#', privacy: '#', refund: '#', terms: '#', disclaimer: '#'
  },
  // "No thanks" links: where each page sends people who decline.
  flow: { fe: '/launch/pro/', pro: '/launch/max/', max: '/launch/agency/', agency: '/launch/teams/', teams: '/launch/bundle/' },
  // Funnel products, in order. Used for the bundle value stack and cross-references.
  products: [
    { key: 'fe', name: 'SmartVideo AI', worth: 47 },
    { key: 'pro', name: 'Pro Unlimited', worth: 67 },
    { key: 'max', name: 'Max Integrations', worth: 67 },
    { key: 'agency', name: 'Agency', worth: 67 },
    { key: 'teams', name: 'Teams', worth: 47 }
  ],
  videoSrc: '/landing-videos/a-hero-loop.mp4'   // placeholder sales video
};
