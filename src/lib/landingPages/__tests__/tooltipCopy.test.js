// Help text for the Video Pages controls: every control has text, none is empty, no sales words, and the copy matches what the code does.
import { readFileSync } from 'node:fs';
import { describe, it, expect, afterEach } from 'vitest';
import { VP_TIPS, BANNED_WORDS } from '../tooltipCopy.js';
import { createTip } from '../tip.js';
import { MAX_ATTEMPTS, MAX_BATCH } from '../enhance/campaign.js';
import { MAX_CONTACTS_PER_IMPORT } from '../csv.js';
import { CHUNK_SIZE } from '../../../components/landingPages/campaignPanel.js';

const WIRING = [
  'src/lib/landingPages/discovery/savedProfilePicker.js', 'src/components/landingPages/businessProfilePanel.js', 'src/lib/landingPages/discovery/review.js', 'src/components/landingPages/campaignPanel.js', 'src/components/landingPages/performancePanel.js',
  'src/components/landingPages/contactsPanel.js', 'src/components/LandingPagesStudio.js', 'src/components/landingPages/publishPanel.js', 'src/components/landingPages/qualificationPanel.js', 'src/components/landingPages/embedPanel.js', 'src/components/landingPages/pageToolsPanel.js', 'src/components/landingPages/pageTypeFilter.js',
].map((f) => readFileSync(f, 'utf8')).join('\n');

describe('Video Pages tooltip copy', () => {
  const entries = Object.entries(VP_TIPS);
  it('has an entry with a label and text for every id, none empty', () => {
    expect(entries.length).toBeGreaterThanOrEqual(25);
    for (const [id, t] of entries) {
      expect(t.label.trim().length, `${id} label`).toBeGreaterThan(2);
      expect(t.text.trim().length, `${id} text`).toBeGreaterThan(15);
      expect(t.text.length, `${id} text length`).toBeLessThan(420);
    }
  });
  it('uses no sales words', () => {
    for (const [id, t] of entries) for (const w of BANNED_WORDS) expect(`${t.label} ${t.text}`.toLowerCase().includes(w), `${id} contains "${w}"`).toBe(false);
  });
  it('every control wired in the UI has copy, and every piece of copy is wired to a control', () => {
    const literal = [...WIRING.matchAll(/createTip\('([A-Za-z]+)'\)/g)].map((m) => m[1]);
    for (const id of literal) expect(VP_TIPS[id], `createTip('${id}') has no copy`).toBeTruthy();
    const mapped = [...WIRING.matchAll(/(?:CARD_TIPS|FIELD_TIPS|SCHED_TIPS) = \{([^}]*)\}/g)].flatMap((m) => [...m[1].matchAll(/:\s*'([A-Za-z]+)'/g)].map((x) => x[1]));
    for (const id of mapped) expect(VP_TIPS[id], `mapped tip '${id}' has no copy`).toBeTruthy();
    for (const [id] of entries) expect(new RegExp(`['"]${id}['"]`).test(WIRING), `copy '${id}' is not used by any control`).toBe(true);
    expect(literal.length + mapped.length).toBeGreaterThan(20);
  });
  it('quotes the numbers the code really uses', () => {
    expect(CHUNK_SIZE).toBe(5); expect(MAX_BATCH).toBe(200); expect(MAX_ATTEMPTS).toBe(3); expect(MAX_CONTACTS_PER_IMPORT).toBe(1000);
    expect(VP_TIPS.bulkConcurrency.text).toContain(`${CHUNK_SIZE} at a time`);
    expect(VP_TIPS.bulkConcurrency.text).toContain(`${MAX_BATCH} contacts`);
    expect(VP_TIPS.bulkSelect.text).toContain(`${MAX_BATCH} per batch`);
    expect(VP_TIPS.bulkRetryCancel.text).toContain(`${MAX_ATTEMPTS} times`);
    expect(VP_TIPS.csvImport.text).toContain(String(MAX_CONTACTS_PER_IMPORT));
  });
  it('does not claim anything remix lacks', () => {
    const all = entries.map(([, t]) => t.text).join(' ').toLowerCase();
    for (const w of ['we host', 'we store', 'hosted for you']) expect(all.includes(w), w).toBe(false);
    expect(VP_TIPS.publishShareCard.text).toMatch(/Nothing is uploaded or hosted/);
    expect(VP_TIPS.statBookingPurchase.text).toMatch(/not counted until a connected calendar or checkout confirms/);
  });
});

describe('createTip behaviour', () => {
  afterEach(() => { document.body.replaceChildren(); });
  const mouse = (type) => { const e = new Event(type, { bubbles: false }); e.pointerType = 'mouse'; return e; };
  it('returns null for an unknown id and a 44 px button otherwise', () => {
    expect(createTip('nope')).toBeNull();
    const t = createTip('statViews'); document.body.appendChild(t);
    const b = t.querySelector('button');
    expect(b.style.width).toBe('44px'); expect(b.style.height).toBe('44px');
    expect(b.getAttribute('aria-label')).toBe('Help: Views');
  });
  it('opens on mouse hover, focus and click; closes on Escape, blur and a tap elsewhere; wires aria-describedby', () => {
    const t = createTip('statViews'); document.body.appendChild(t);
    const b = t.querySelector('button');
    expect(document.querySelector('[role=tooltip]')).toBeNull();
    t.dispatchEvent(mouse('pointerenter'));
    const bubble = document.querySelector('[role=tooltip]');
    expect(bubble.textContent).toBe(VP_TIPS.statViews.text);
    expect(b.getAttribute('aria-describedby')).toBe(bubble.id);
    t.dispatchEvent(mouse('pointerleave'));
    expect(document.querySelector('[role=tooltip]')).toBeNull();
    b.dispatchEvent(new Event('focus'));
    expect(document.querySelector('[role=tooltip]')).not.toBeNull();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(document.querySelector('[role=tooltip]')).toBeNull();
    expect(b.hasAttribute('aria-describedby')).toBe(false);
    b.click();
    expect(document.querySelector('[role=tooltip]')).not.toBeNull();
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(document.querySelector('[role=tooltip]')).toBeNull();
    b.click(); b.dispatchEvent(new Event('blur'));
    expect(document.querySelector('[role=tooltip]')).toBeNull();
  });
  it('ignores touch hover, and a tip inside a label does not toggle the label control', () => {
    const l = document.createElement('label'); const c = document.createElement('input'); c.type = 'checkbox'; l.append(c, createTip('statViews')); document.body.appendChild(l);
    const touch = new Event('pointerenter'); touch.pointerType = 'touch'; l.querySelector('[data-vp-tip]').dispatchEvent(touch);
    expect(document.querySelector('[role=tooltip]')).toBeNull();
    l.querySelector('button').click();
    expect(c.checked).toBe(false);
  });
  it('shows one bubble at a time', () => {
    const a = createTip('statViews'); const b = createTip('statPlays'); document.body.append(a, b);
    a.querySelector('button').click(); b.querySelector('button').click();
    expect(document.querySelectorAll('[role=tooltip]').length).toBe(1);
  });
});
