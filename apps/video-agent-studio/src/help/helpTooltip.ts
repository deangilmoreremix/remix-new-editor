import { helpHeading, lookupHelp, type HelpMatch } from './helpLookup';

const CONTROL = 'button,[role=button],[role=tab],[role=menuitem],select,summary,input,textarea,[role=slider],[role=switch]';
const SHOW_DELAY_MS = 380;
let installed = false;

/**
 * Every name a control may be known by, best first. The first one that has a help entry wins, so a toggle titled
 * "Collapse" still shows the help for the section whose name is its visible text.
 */
function labelsOf(el: HTMLElement): string[] {
  const names: (string | null | undefined)[] = [
    el.closest<HTMLElement>('[data-help]')?.getAttribute('data-help'),
    el.getAttribute('aria-label'),
    el.getAttribute('data-tip'),
    el.getAttribute('data-help-title'),
  ];
  if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement) {
    names.push(el.labels?.[0]?.textContent, el.getAttribute('title'), el.getAttribute('placeholder'));
    // A <select> with no name of its own is known by its first option, such as "＋ Add effect…".
    if (el instanceof HTMLSelectElement) names.push(el.options[0]?.text, el.innerText);
  } else {
    // innerText is the visible text: it leaves out the <title> of an SVG icon, which textContent would include.
    names.push(el.innerText, el.getAttribute('title'), el.getAttribute('placeholder'));
  }
  return names.filter((name): name is string => typeof name === 'string' && name.trim() !== '');
}

function findHelp(el: HTMLElement): { label: string; match: HelpMatch } | null {
  for (const label of labelsOf(el)) {
    const match = lookupHelp(label);
    if (match) return { label, match };
  }
  return null;
}

function build(): HTMLDivElement {
  const tip = document.createElement('div');
  tip.id = 'cc-help-tip';
  tip.setAttribute('role', 'tooltip');
  tip.hidden = true;
  document.body.appendChild(tip);
  return tip;
}

function fill(tip: HTMLElement, heading: string, what: string, how: string): void {
  tip.replaceChildren();
  const add = (cls: string, text: string, tag = 'div') => {
    const node = document.createElement(tag);
    node.className = cls;
    node.textContent = text;
    tip.appendChild(node);
  };
  add('cc-help-title', heading, 'strong');
  add('cc-help-what', what);
  add('cc-help-how-label', 'How to use');
  add('cc-help-how', how);
}

function place(tip: HTMLElement, target: HTMLElement): void {
  const r = target.getBoundingClientRect();
  const w = tip.offsetWidth;
  const h = tip.offsetHeight;
  const left = Math.max(8, Math.min(r.left + r.width / 2 - w / 2, window.innerWidth - w - 8));
  const below = r.bottom + 8 + h <= window.innerHeight;
  tip.style.left = `${left}px`;
  tip.style.top = `${below ? r.bottom + 8 : Math.max(8, r.top - h - 8)}px`;
}

/** Installs one delegated tooltip for the whole app: hover or keyboard focus on any control with a help entry. */
export function installHelpTooltips(): () => void {
  if (installed || typeof document === 'undefined') return () => {};
  installed = true;
  const tip = build();
  let current: HTMLElement | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const hide = () => {
    clearTimeout(timer);
    tip.hidden = true;
    if (current) {
      current.removeAttribute('data-help-on');
      current.removeAttribute('aria-describedby');
      const saved = current.getAttribute('data-help-title');
      if (saved !== null) { current.setAttribute('title', saved); current.removeAttribute('data-help-title'); }
    }
    current = null;
  };
  const show = (el: HTMLElement) => {
    const found = findHelp(el);
    if (!found) return;
    const { label, match } = found;
    hide();
    current = el;
    el.setAttribute('data-help-on', '');
    const title = el.getAttribute('title');
    if (title !== null) { el.setAttribute('data-help-title', title); el.removeAttribute('title'); }
    fill(tip, helpHeading(label), match.entry.what, match.entry.how);
    tip.hidden = false;
    el.setAttribute('aria-describedby', tip.id);
    place(tip, el);
  };
  const target = (event: Event) => (event.target instanceof Element ? event.target.closest<HTMLElement>(CONTROL) : null);

  const over = (event: PointerEvent) => {
    if (event.pointerType === 'touch') return;
    const el = target(event);
    if (!el || el === current) return;
    if (findHelp(el)) el.setAttribute('data-help-on', '');
    hide();
    clearTimeout(timer);
    timer = setTimeout(() => show(el), SHOW_DELAY_MS);
  };
  const out = (event: PointerEvent) => { if (target(event)) hide(); };
  const focus = (event: FocusEvent) => {
    const el = target(event);
    if (el && el.matches(':focus-visible')) show(el);
  };
  const key = (event: KeyboardEvent) => { if (event.key === 'Escape') hide(); };

  document.addEventListener('pointerover', over, true);
  document.addEventListener('pointerout', out, true);
  document.addEventListener('pointerdown', hide, true);
  document.addEventListener('focusin', focus, true);
  document.addEventListener('focusout', hide, true);
  document.addEventListener('keydown', key, true);
  window.addEventListener('scroll', hide, true);
  return () => {
    hide();
    document.removeEventListener('pointerover', over, true);
    document.removeEventListener('pointerout', out, true);
    document.removeEventListener('pointerdown', hide, true);
    document.removeEventListener('focusin', focus, true);
    document.removeEventListener('focusout', hide, true);
    document.removeEventListener('keydown', key, true);
    window.removeEventListener('scroll', hide, true);
    tip.remove();
    installed = false;
  };
}
