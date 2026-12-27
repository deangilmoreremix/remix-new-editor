/**
 * The pure (no React) half of section visibility, so a Server Component can use it.
 *
 *   visibilityOf(showWhen)                 plain `showWhen` -> { devices, when } for isVisible
 *   filterHiddenSections(data, ctx)        a COPY of the Puck data without the sections the viewer must not receive
 *
 * What this does and does not protect (remix): the public page is drawn in the browser from the page's saved data, which anyone can
 * read from the database (the public read policy returns the whole config). Taking a section out before drawing keeps it out of the
 * visitor's screen, but its text is still part of that saved data, so never put anything private in a section that is hidden. Device
 * rules are CSS (they hide nothing private, only what does not fit the screen).
 */
import { isVisible } from '../enhance/variants.js';
import { TOKEN_KEYS, TOKEN_OPS, visibilityOf, sanitizeShowWhen, sanitizeShowWhenTree, isComponent, isSlot } from './showWhenBounds.js';

export { TOKEN_KEYS, TOKEN_OPS, visibilityOf, sanitizeShowWhen, sanitizeShowWhenTree };


/**
 * Remove every section the viewer may not see (nested ones too) from a copy of the Puck data. Only the non-device part
 * of the rule is tested here. `ctx` = { tokens, personalLink, now }, the same values the client uses.
 * A hidden section is gone from what is drawn; it is still in the saved page data (see above).
 */
export function filterHiddenSections(data, ctx = {}) {
  if (!data || typeof data !== 'object') return data;
  const view = { tokens: ctx.tokens || {}, personalLink: ctx.personalLink === true, now: ctx.now ?? Date.now() };
  const keep = (c) => {
    const vis = visibilityOf(c.props.showWhen);
    return !(vis && vis.when && !isVisible({ when: vis.when }, view));
  };
  const clean = (list) => list.filter(keep).map((c) => {
    const props = {};
    for (const [k, v] of Object.entries(c.props)) props[k] = isSlot(v) ? clean(v) : v;
    return { ...c, props };
  });
  const out = { ...data };
  if (Array.isArray(data.content)) out.content = clean(data.content);
  if (data.zones && typeof data.zones === 'object') {
    out.zones = Object.fromEntries(Object.entries(data.zones).map(([k, v]) => [k, Array.isArray(v) ? clean(v.filter(isComponent)) : v]));
  }
  return out;
}

