// A draft Video Page seeded from a SmartReports audit.
//
// The page is a starting point the person edits: nothing here creates, saves, publishes or sends. The Video Pages picker applies this seed to the design the person chooses, and
// the page is only saved when they press the picker's own Save (always as a draft). Every string comes from the already-sanitised handoff payload, which is text written by an
// audit of someone else's website, so it is cleaned again here: no `{{token}}` or `[[highlight]]` syntax can come through, lengths are capped, and the web addresses kept are https only.
// What the audit READ is labelled as found on the website, with where and when; what it only SUGGESTS is labelled as a recommendation. Prices appear only when the person set them.
import type { HandoffPayload } from './handoff';

export interface AuditPageSection { eyebrow: string; title: string; text: string }
export interface AuditPageSeed {
  eyebrow: string; headline: string; subhead: string;
  bullets: string[];
  button: { label: string; url: string } | null;
  sections: AuditPageSection[];
  accent: string;
}

// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f]/g;
/** Plain text for a page block: no template tokens, no highlight brackets, no control characters, capped. */
const clean = (v: unknown, n: number): string => String(v ?? '').replace(CONTROL, ' ').replace(/\{\{|\}\}/g, '').replace(/\[\[|\]\]/g, '').replace(/\s+/g, ' ').trim().slice(0, n);
const hostOf = (u: string): string => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
const dayOf = (iso: string): string => (/^\d{4}-\d{2}-\d{2}/.test(iso) ? iso.slice(0, 10) : '');
const money = (n: number | null): string => (n === null ? '' : `$${Number.isInteger(n) ? n : n.toFixed(2)}`);

/** The text a draft page starts from, or null when there is nothing to say (no business name). Pure: no network, no storage. */
export function auditPageSeed(p: HandoffPayload): AuditPageSeed | null {
  const name = clean(p.business.name, 100);
  if (!name) return null;
  const place = clean(p.business.place, 80);
  const sections: AuditPageSection[] = [];

  // What the audit read, with where and when. A finding's evidence is the observed sentence; its action is only a suggestion and goes in the next section.
  const found = p.findings.slice(0, 3).map((f) => {
    const ev = f.evidence[0];
    const where = ev && ev.source ? ` (seen on ${hostOf(ev.source) || 'the website'}${dayOf(ev.collectedAt) ? `, ${dayOf(ev.collectedAt)}` : ''})` : '';
    return `${clean(ev && ev.text ? ev.text : f.title, 170)}${where}`;
  }).filter(Boolean);
  if (found.length) sections.push({ eyebrow: 'Found on your website', title: 'What an audit of your site found', text: found.map((x) => `• ${x}`).join('\n') });

  const todo = p.findings.slice(0, 3).map((f) => clean(f.action || f.title, 200)).filter(Boolean);
  if (todo.length) sections.push({ eyebrow: 'Recommendations', title: 'What we would do first', text: todo.map((x) => `• ${x}`).join('\n') });

  const services = [...new Set(p.findings.map((f) => clean(f.service, 80)).filter(Boolean))].slice(0, 5);
  if (services.length) sections.push({ eyebrow: 'Recommended services', title: 'Services that fit these findings', text: services.map((x) => `• ${x}`).join('\n') });

  // Prices only as the person set them on the proposal; an unpriced item is said to be unpriced, never shown as free or estimated.
  if (p.proposal.saved && p.proposal.packages.length) {
    const lines = p.proposal.packages.slice(0, 3).map((pk) => {
      const price = [pk.oneTime !== null ? `${money(pk.oneTime)} one-time` : '', pk.monthly !== null ? `${money(pk.monthly)} a month` : ''].filter(Boolean).join(' and ');
      const note = pk.unpriced ? `${price ? ', plus ' : ''}${pk.unpriced} item${pk.unpriced === 1 ? '' : 's'} not priced yet` : '';
      return `• ${clean(pk.name, 40)}: ${clean(pk.items.slice(0, 5).join(', '), 200)}${price || note ? ` (${price}${note})` : ''}`;
    });
    sections.push({ eyebrow: 'Package options', title: 'Options for working together', text: lines.join('\n') });
  }

  const cta = p.ctas.find((c) => c.url);
  return {
    eyebrow: 'A review made for you',
    headline: `A closer look at ${name}'s online presence`,
    subhead: `What an audit of ${hostOf(p.business.website) || 'your website'}${place ? ` (${place})` : ''} found, where each finding was seen, and what we suggest. Findings are marked as found; suggestions are marked as recommendations.`,
    bullets: [],
    // The button is the site's own published call to action, never an invented booking link.
    button: cta ? { label: clean(cta.text, 40) || 'Get in touch', url: cta.url } : null,
    sections,
    accent: p.brand.colors[0] || '',
  };
}

interface PuckItem { type?: string; props?: Record<string, unknown> }
interface PuckLike { content?: PuckItem[]; [k: string]: unknown }

/**
 * Writes the seed into the design's data: the first block with a headline (the hero) gets the headline, sub-headline, label and button, and one text block per section goes right
 * after it. Copies the data (never mutates the template); returns what it changed so the editor can say so. Designs with no headline block are left alone.
 */
export function applyAuditSeedToPuck<T extends PuckLike | null | undefined>(data: T, seed: AuditPageSeed): { data: T; applied: string[] } {
  if (!data || !Array.isArray(data.content)) return { data, applied: [] };
  const at = data.content.findIndex((b) => b && typeof b.props?.headline === 'string');
  if (at === -1) return { data, applied: [] };
  const hero = data.content[at];
  const props: Record<string, unknown> = { ...hero.props };
  const applied: string[] = [];
  const put = (key: string, value: unknown, label: string) => { if (value && key in props) { props[key] = value; applied.push(label); } };
  put('eyebrow', seed.eyebrow, 'label');
  put('headline', seed.headline, 'headline');
  put('subhead', seed.subhead, 'sub-headline');
  if (seed.bullets.length && 'bullets' in props) { props.bullets = seed.bullets.map((text) => ({ text })); applied.push('tick list'); }
  if (seed.button && 'buttons' in props) { props.buttons = [{ label: seed.button.label, url: seed.button.url }]; applied.push('button'); }
  const blocks: PuckItem[] = seed.sections.map((s, i) => ({ type: 'TextBlock', props: { id: `audit-${i + 1}`, eyebrow: s.eyebrow, title: s.title, text: s.text, align: 'left' } }));
  if (blocks.length) applied.push(`${blocks.length} text section${blocks.length === 1 ? '' : 's'}`);
  const content = data.content.slice();
  content.splice(at, 1, { ...hero, props }, ...blocks);
  return { data: { ...data, content } as T, applied };
}
