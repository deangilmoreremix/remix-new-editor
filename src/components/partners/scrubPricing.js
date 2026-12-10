// Takes pricing out of the homepage sections when they are reused on /partners/.
//
// The partners page renders the very same section components as the homepage, so the two stay
// identical in look and order. Those components carry the customer offer (the $199 lifetime
// badge, price stats, "$50/month" copy, Stripe checkout buttons). This module edits each
// section's DOM after it renders, so the homepage files stay untouched:
//   - price badges and price stats are removed or swapped for partner facts,
//   - copy that quotes prices is reworded,
//   - every checkout button is replaced with one that goes to the partner signup.
//
// If a homepage section later gains new pricing copy, findPriceText() logs it in the console
// so it can be added here.

import { COMMISSION_RATE } from './partnersData.js';

const PRICE_PATTERN = /\$\s?\d|lifetime offer|lifetime access|one-time price|\/\s?month|per month/i;

function textNodes(root) {
  const walker = document.createTreeWalker(root, window.NodeFilter.SHOW_TEXT);
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  return nodes;
}

/** Replaces `from` with `to` inside every text node of `root` that contains it. */
function replaceText(root, from, to) {
  textNodes(root).forEach((node) => {
    if (node.nodeValue.includes(from)) node.nodeValue = node.nodeValue.replace(from, to);
  });
}

/** Rewrites the whole text node that contains `snippet`, keeping its surrounding whitespace. */
function rewriteText(root, snippet, text) {
  textNodes(root).forEach((node) => {
    if (!node.nodeValue.includes(snippet)) return;
    const lead = node.nodeValue.match(/^\s*/)[0];
    const trail = node.nodeValue.match(/\s*$/)[0];
    node.nodeValue = lead + text + trail;
  });
}

/** The smallest pill (`.inline-flex`/`.rounded-full`) around an element whose text matches. */
function removePills(root, test) {
  root.querySelectorAll('span').forEach((span) => {
    if (span.children.length || !test(span.textContent.trim())) return;
    const pill = span.closest('.rounded-full.inline-flex, .inline-flex.rounded-full');
    if (pill && root.contains(pill)) pill.remove();
  });
}

/** Lifetime-offer and price pills (section headings, final CTA). */
function removePriceBadges(root) {
  removePills(root, (text) => /^lifetime offer$/i.test(text) || /^\$\d[\d,.]*$/.test(text));
}

/** Swaps a price stat (".stat-item" with a $ figure or "Lifetime") for the commission rate. */
function swapPriceStats(root) {
  root.querySelectorAll('.stat-item').forEach((stat) => {
    if (!/\$\d|lifetime/i.test(stat.textContent)) return;
    const [figure, label] = stat.children.length >= 2
      ? [stat.children[0], stat.children[stat.children.length - 1]]
      : [stat, null];
    // Keep the figure's own classes and any glow element; only change the number.
    const priceSpan = figure.querySelector('span') || null;
    if (priceSpan && /\$\d/.test(priceSpan.textContent)) {
      priceSpan.textContent = COMMISSION_RATE;
      priceSpan.className = 'text-emerald-400';
    } else {
      figure.textContent = COMMISSION_RATE;
    }
    if (label) label.textContent = 'Partner Commission';
  });
}

/**
 * Replaces a button with a copy that has no listeners (dropping the Stripe redirect) and points
 * it at the partner signup.
 */
export function rewireButton(button, label, onClick) {
  if (!button) return null;
  const copy = button.cloneNode(true);
  if (label != null) {
    const svg = copy.querySelector('svg');
    copy.textContent = `${label} `;
    if (svg) copy.appendChild(svg);
  }
  copy.addEventListener('click', onClick);
  button.replaceWith(copy);
  return copy;
}

const SECTION_FIXES = {
  hook(section, ctx) {
    replaceText(section, 'replaces 10+ subscriptions', 'replaces 10+ separate tools');
    rewireButton(section.querySelector('#hook-cta-start'), 'Become a Partner →', ctx.goToSignup);
  },
  engines(section) {
    swapPriceStats(section);
  },
  problem(section) {
    rewriteText(section, 'Subscription Overload', 'Tool Overload');
    rewriteText(
      section,
      '$50/month',
      'One app for images, another for video, another for VFX... Every switch costs time, and it still leaves gaps in your creative workflow.',
    );
    replaceText(section, 'You don\'t need 10 different subscriptions', 'You don\'t need 10 different tools');
  },
  comparison(section) {
    replaceText(section, 'Why Keep Paying For', 'Why Keep Juggling');
    rewriteText(
      section,
      'Most creators waste hundreds of dollars',
      "Most creators lose hours to fragmented AI tools that don't work together. Here's what that really looks like:",
    );
    rewriteText(section, '$30–$100/month per tool', 'A separate tool for every job');
    rewriteText(section, 'Lifetime access, no subscriptions', 'One studio for every job');
    rewriteText(section, 'The Math Is Simple:', 'The Difference Is Simple:');
    rewriteText(
      section,
      'Stop paying $200+/month',
      'Stop stitching fragmented tools together. Create, edit and deliver everything from one platform.',
    );
  },
  agency(section) {
    replaceText(section, 'expensive software subscriptions', 'a pile of disconnected software');
  },
};

/** Removes or rewrites pricing in one rendered homepage section. */
export function scrubPricing(section, sectionId, ctx) {
  if (!section || section.closest?.('[data-keep-prices]') || section.hasAttribute?.('data-keep-prices')) return section;
  SECTION_FIXES[sectionId]?.(section, ctx);
  removePriceBadges(section);
  swapPriceStats(section);
  return section;
}

/** Text in `root` that still reads like a price, for a console check during development. */
export function findPriceText(root) {
  return textNodes(root)
    .map((node) => node.nodeValue.trim())
    .filter((text) => text && PRICE_PATTERN.test(text));
}
