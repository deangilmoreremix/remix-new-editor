// CheckoutCTA — contextual video-section checkout button.
//
// Redesigned to match the exit-intent modal's aesthetic:
//   - Solid cyan-400 background (no gradient)
//   - 12px border radius
//   - Inter font (loaded in index.html via Google Fonts)
//   - Modal-style shadows and hover transform (translateY)
//   - Provider icons in a separate card below the button
//   - Subtext below the button
//
// Usage:
//   const el = CheckoutCTA({
//     variant: 'primary',
//     offer: {
//       id: 'cinematic-trailers',
//       cta: 'GET AI CINEMATIC STORY STUDY — {price}',
//       price: '$199',
//     },
//     providers: ['visa','mastercard','amex','discover','jcb','affirm','klarna','afterpay'],
//     subtext: 'Secure checkout • 7 to 10 day money-back guarantee',
//     onCheckout: () => { window.location.href = 'https://buy.stripe.com/...'; },
//   });

const PROVIDER_SYMBOLS = {
  visa: `<path d="M4 9.5h6.5c2 0 3.2 1 3.2 2.5S12.5 14 10.5 14H4V9.5zM5 10.5v2h4.5c.8 0 1.5-.4 1.5-1s-.7-1-1.5-1H5v2zm0 3.5v2.5h6c1.5 0 2.5-.8 2.5-2s-1-2-2.5-2H5v1.5h4.5c.5 0 1 .3 1 .8 0 .5-.5.7-1 .7H5v1.5zM16 9.5h2.5l1.5 3.5h.1L21.5 9.5H24l-2.5 5.5h-2L16 9.5zM11 9.5h2.5v5.5h-2.5V9.5z"/>`,
  mastercard: `<circle cx="10" cy="12" r="6" fill="currentColor" opacity="0.9"/><circle cx="18" cy="12" r="6" fill="currentColor" opacity="0.6"/>`,
  amex: `<path d="M12 4.5l-5 9h2l.5-1h3l.5 1h2L12 4.5zm-1.5 5.5l1-2h1.5l1 2h-3.5zM19 13h-2.5l-.5-1h-2l-.5 1H11.5l2.5-5.5H17L19 13zm-2-2.5h-1l-.3-.5-.2.5h-.5L15 7.5h1.5l.5 1 .2-.5h.3l.2.5.5-1H17z"/>`,
  discover: `<path d="M12 3c-4.97 0-9 4.03-9 9s4.03 9 9 9 9-4.03 9-9-4.03-9-9-9zm0 16.5c-4.14 0-7.5-3.36-7.5-7.5S7.86 4.5 12 4.5s7.5 3.36 7.5 7.5-3.36 7.5-7.5 7.5zM14 8.5v3h2.5v1H14v3h3v1h-4.5V8.5H14z"/>`,
  jcb: `<rect x="2" y="4" width="20" height="16" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.8"/><rect x="6" y="7" width="5" height="7" rx="1" fill="currentColor" opacity="0.9"/><rect x="13" y="7" width="5" height="7" rx="1" fill="currentColor" opacity="0.6"/>`,
  affirm: `<path d="M10.5 6.5c-2 0-3.5 1.5-3.5 3.5s1.5 3.5 3.5 3.5c1 0 2-.4 2.5-1l.5.7h1.8V6.5H14l.5.7c-.5.6-1.5 1-2.5 1-1.7 0-3-1.3-3-3s1.3-3 3-3c1 0 1.8.4 2.5 1 .3.3.5.7.5 1.2v.6h-1.8v-.6c0-.3-.2-.7-.5-1-.3-.3-.7-.4-1.2-.4zM18 6.5h1.8v5.8l2 2.2H22l-2.2-2.5L22 9h-1.8l-1.2 1.5L18 9h-1.5v3h1.5V6.5H18z"/>`,
  klarna: `<circle cx="12" cy="12" r="9.5" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M9 9.5c0-1.7 1.3-3 3-3 .8 0 1.5.3 2 .7.2.2.4.4.6.7.2.3.3.5.3.8h-2c0-.2-.2-.5-.5-.5-.3 0-.5.2-.5.5 0 .2 0 .3.2.5l.2.3c.5.5.7 1 .7 1.5 0 1-.8 1.8-1.8 1.8h-2.5v-5.8z" fill="currentColor"/>`,
  afterpay: `<circle cx="12" cy="12" r="9.5" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M9 10.5v3h3.5v1.5H9V19h4.5v-1.5H10V16h3v-1.5H10V10.5H9z" fill="currentColor"/>`,
};

let symbolsInjected = false;
let stylesInjected = false;

// Exact modal design tokens from exit-intent-modal.html
const TOKENS = {
  bgDeep: '#020205',
  bgSurface: '#05070b',
  bgCard: 'rgba(255, 255, 255, 0.025)',
  borderCard: 'rgba(255, 255, 255, 0.08)',
  borderLight: 'rgba(255, 255, 255, 0.12)',
  primary: '#22d3ee',
  primaryHover: '#34d399',
  primarySoft: 'rgba(34, 211, 238, 0.10)',
  primaryGlow: 'rgba(34, 211, 238, 0.25)',
  textPrimary: '#ffffff',
  textSecondary: '#a1a1aa',
  textMuted: '#52525b',
  danger: '#ef4444',
  success: '#22c55e',
  radiusLg: '1.5rem',
  transitionFast: '150ms cubic-bezier(0.4, 0, 0.2, 1)',
  transitionNormal: '300ms cubic-bezier(0.4, 0, 0.2, 1)',
};

function injectStyles() {
  if (stylesInjected) return;
  stylesInjected = true;

  const style = document.createElement('style');
  style.textContent = `
    /* ===== Checkout CTA Button — matches .cta-button from exit-intent-modal.html ===== */

    .checkout-cta {
      font-family: Inter, system-ui, -apple-system, sans-serif;
      -webkit-tap-highlight-color: transparent;
    }

    /* Primary button — exact clone of modal .cta-button */
    .checkout-cta--primary {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 10px;
      width: 100%;
      max-width: 480px;
      background: ${TOKENS.primary};
      color: ${TOKENS.bgDeep};
      font-size: 16px;
      font-weight: 800;
      text-align: center;
      padding: 18px 24px;
      border-radius: 12px;
      text-decoration: none;
      border: none;
      cursor: pointer;
      position: relative;
      overflow: hidden;
      transition: all ${TOKENS.transitionNormal};
      box-shadow: 0 0 20px ${TOKENS.primaryGlow}, 0 8px 30px rgba(34, 211, 238, 0.2);
      letter-spacing: 0.3px;
      text-transform: uppercase;
      font-size: 16px;
    }

    .checkout-cta--primary:hover {
      background: ${TOKENS.primaryHover};
      box-shadow: 0 0 30px ${TOKENS.primaryGlow}, 0 12px 40px rgba(34, 211, 238, 0.3);
      transform: translateY(-2px);
    }

    .checkout-cta--primary:active {
      transform: translateY(0) scale(0.98);
    }

    .checkout-cta--primary .cta-arrow {
      display: inline-block;
      transition: transform ${TOKENS.transitionFast};
    }

    .checkout-cta--primary:hover .cta-arrow {
      transform: translateX(4px);
    }

    /* Focus ring */
    .checkout-cta--primary:focus-visible {
      outline: none;
      box-shadow: 0 0 0 2px ${TOKENS.bgDeep}, 0 0 0 4px ${TOKENS.primary};
    }

    /* Inline button — same style, compact */
    .checkout-cta--inline {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 10px;
      width: 100%;
      background: ${TOKENS.primary};
      color: ${TOKENS.bgDeep};
      font-size: 14px;
      font-weight: 800;
      text-align: center;
      padding: 14px 20px;
      border-radius: 12px;
      text-decoration: none;
      border: none;
      cursor: pointer;
      position: relative;
      overflow: hidden;
      transition: all ${TOKENS.transitionNormal};
      box-shadow: 0 0 20px ${TOKENS.primaryGlow}, 0 8px 30px rgba(34, 211, 238, 0.2);
      letter-spacing: 0.3px;
      text-transform: uppercase;
    }

    .checkout-cta--inline:hover {
      background: ${TOKENS.primaryHover};
      box-shadow: 0 0 30px ${TOKENS.primaryGlow}, 0 12px 40px rgba(34, 211, 238, 0.3);
      transform: translateY(-2px);
    }

    .checkout-cta--inline:active {
      transform: translateY(0) scale(0.98);
    }

    .checkout-cta--inline .cta-arrow {
      display: inline-block;
      transition: transform ${TOKENS.transitionFast};
    }

    .checkout-cta--inline:hover .cta-arrow {
      transform: translateX(4px);
    }

    .checkout-cta--inline:focus-visible {
      outline: none;
      box-shadow: 0 0 0 2px ${TOKENS.bgDeep}, 0 0 0 4px ${TOKENS.primary};
    }

    /* Subtext — matches modal .cta-sub */
    .checkout-subtext {
      text-align: center;
      font-size: 12px;
      color: ${TOKENS.textMuted};
      margin-top: 12px;
      line-height: 1.5;
      font-family: Inter, system-ui, -apple-system, sans-serif;
    }

    /* Provider card — matches modal .value-column / .bonus-card styling */
    .checkout-providers {
      margin-top: 12px;
      padding: 12px 16px;
      background: ${TOKENS.bgCard};
      border: 1px solid ${TOKENS.borderCard};
      border-radius: 12px;
      backdrop-filter: blur(8px);
      -webkit-backdrop-filter: blur(8px);
    }

    .checkout-providers .sr-only {
      position: absolute;
      width: 1px;
      height: 1px;
      padding: 0;
      margin: -1px;
      overflow: hidden;
      clip: rect(0, 0, 0, 0);
      white-space: nowrap;
      border: 0;
    }

    .checkout-providers-row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
      justify-content: center;
    }

    .checkout-provider-icon {
      width: 22px;
      height: 22px;
      opacity: 0.75;
      transition: opacity 0.3s ease, transform 0.3s ease;
      flex-shrink: 0;
      fill: ${TOKENS.primary};
    }

    .checkout-cta--primary:hover .checkout-provider-icon {
      opacity: 1;
    }

    /* Ripple effect */
    @keyframes checkout-ripple-anim {
      0% { transform: scale(0); opacity: 0.6; }
      100% { transform: scale(4); opacity: 0; }
    }

    /* Reduced motion */
    @media (prefers-reduced-motion: reduce) {
      .checkout-cta--primary,
      .checkout-cta--inline {
        transition: none;
        transform: none;
      }
      .checkout-cta--primary:hover,
      .checkout-cta--inline:hover {
        background: ${TOKENS.primaryHover};
        box-shadow: 0 0 30px ${TOKENS.primaryGlow}, 0 12px 40px rgba(34, 211, 238, 0.3);
      }
      .checkout-cta--primary .cta-arrow,
      .checkout-cta--inline .cta-arrow {
        transform: none;
      }
      .checkout-cta-enter {
        opacity: 1;
        transform: none;
      }
    }
  `;
  document.head.appendChild(style);
}

function injectProviderSymbols() {
  if (symbolsInjected) return;
  symbolsInjected = true;

  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('width', '0');
  svg.setAttribute('height', '0');
  svg.style.position = 'absolute';
  svg.style.overflow = 'hidden';

  for (const [name, path] of Object.entries(PROVIDER_SYMBOLS)) {
    const symbol = document.createElementNS('http://www.w3.org/2000/svg', 'symbol');
    symbol.setAttribute('id', `provider-${name}`);
    symbol.setAttribute('viewBox', '0 0 24 24');
    symbol.innerHTML = `<g fill="${TOKENS.primary}">${path}</g>`;
    svg.appendChild(symbol);
  }

  document.body.appendChild(svg);
}

function createProviderIcon(name, size = 22) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('width', `${size}px`);
  svg.setAttribute('height', `${size}px`);
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  svg.classList.add('checkout-provider-icon');

  const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
  use.setAttribute('href', `#provider-${name}`);
  svg.appendChild(use);

  return svg;
}

function createRippleEffect(button, event) {
  const ripple = document.createElement('span');
  ripple.classList.add('checkout-ripple');

  const rect = button.getBoundingClientRect();
  const size = Math.max(rect.width, rect.height);
  const x = event.clientX - rect.left - size / 2;
  const y = event.clientY - rect.top - size / 2;

  ripple.style.cssText = `
    position: absolute;
    width: ${size}px;
    height: ${size}px;
    left: ${x}px;
    top: ${y}px;
    border-radius: 50%;
    background: rgba(255, 255, 255, 0.35);
    transform: scale(0);
    animation: checkout-ripple-anim 0.6s ease-out forwards;
    pointer-events: none;
    z-index: 10;
  `;

  button.appendChild(ripple);
  ripple.addEventListener('animationend', () => ripple.remove());
}

/**
 * CheckoutCTA — modal-inspired checkout button.
 *
 * @param {Object} params
 * @param {'primary'|'inline'} params.variant
 * @param {Object} params.offer  - { id, cta, price }
 *   cta should contain '{price}' placeholder for dynamic price injection
 * @param {string[]} params.providers
 * @param {string} params.subtext
 * @param {Function} params.onCheckout
 * @returns {HTMLElement} - button (inline) or wrapper div (primary)
 */
function CheckoutCTA({ variant = 'primary', offer = {}, providers = [], subtext = '', onCheckout = () => {} }) {
  const isPrimary = variant === 'primary';
  const {
    id = 'checkout',
    cta = 'GET STARTED',
    price = '',
  } = offer;

  injectStyles();
  injectProviderSymbols();

  // Replace {price} placeholder in cta text
  const buttonText = price ? cta.replace('{price}', price) : cta;

  if (!isPrimary) {
    // Inline: just the button
    const button = document.createElement('button');
    button.type = 'button';
    button.setAttribute('data-checkout-cta', id);
    button.setAttribute('aria-label', buttonText);
    button.classList.add('checkout-cta', 'checkout-cta--inline');

    button.textContent = buttonText;

    const arrow = document.createElement('span');
    arrow.setAttribute('aria-hidden', 'true');
    arrow.classList.add('cta-arrow');
    arrow.innerHTML = '→';
    button.appendChild(arrow);

    button.addEventListener('click', (event) => {
      createRippleEffect(button, event);
      setTimeout(() => onCheckout(), 250);
    });

    return button;
  }

  // Primary: wrapper with button + subtext + provider card
  const wrapper = document.createElement('div');
  wrapper.classList.add('checkout-cta-wrapper');
  wrapper.setAttribute('data-checkout-wrapper', id);
  wrapper.style.cssText = `
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0;
    width: 100%;
    max-width: 480px;
    margin-left: auto;
    margin-right: auto;
  `;

  const button = document.createElement('button');
  button.type = 'button';
  button.setAttribute('data-checkout-cta', id);
  button.setAttribute('aria-label', buttonText);
  button.classList.add('checkout-cta', 'checkout-cta--primary');

  button.textContent = buttonText;

  const arrow = document.createElement('span');
  arrow.setAttribute('aria-hidden', 'true');
  arrow.classList.add('cta-arrow');
  arrow.innerHTML = '→';
  button.appendChild(arrow);

  button.addEventListener('click', (event) => {
    createRippleEffect(button, event);
    setTimeout(() => onCheckout(), 250);
  });

  wrapper.appendChild(button);

  // Subtext
  if (subtext) {
    const sub = document.createElement('span');
    sub.classList.add('checkout-subtext');
    sub.textContent = subtext;
    wrapper.appendChild(sub);
  }

  // Provider card
  if (providers.length > 0) {
    const providerCard = document.createElement('div');
    providerCard.classList.add('checkout-providers');

    const srOnly = document.createElement('span');
    srOnly.classList.add('sr-only');
    srOnly.textContent = 'We accept Visa, Mastercard, American Express, Discover, JCB, Affirm, Klarna, and Afterpay.';
    providerCard.appendChild(srOnly);

    const row = document.createElement('div');
    row.classList.add('checkout-providers-row');

    providers.forEach((name, i) => {
      const iconWrap = document.createElement('span');
      iconWrap.style.cssText = `
        display: flex;
        align-items: center;
        justify-content: center;
        transition: transform 0.3s ease ${i * 30}ms;
      `;
      iconWrap.appendChild(createProviderIcon(name, 22));
      row.appendChild(iconWrap);
    });

    providerCard.appendChild(row);
    wrapper.appendChild(providerCard);
  }

  return wrapper;
}

export default CheckoutCTA;
