/**
 * Section visibility: every component can carry `showWhen`, a few plain choices (which devices, personal link or not,
 * one test on a personal-link value, a date window). The rule engine is enhance/variants.js (isVisible/evaluateRule).
 *
 *   - Devices are decided by CSS (data-hide-* on a wrapper + media queries in page-editor-visibility.css), so the server HTML is
 *     already right and nothing flashes in on the wrong device.
 *   - The other tests run at render with the page's tokens, personal-link flag and clock.
 *   - In the editor a hidden section is still drawn, with a badge that says when it is hidden, so it can be edited.
 */
import { usePage } from './context.js';
import { DEVICES, isVisible } from '../enhance/variants.js';
import { visibilityOf, TOKEN_KEYS, TOKEN_OPS } from './visibilityRules.js';

export { visibilityOf };

const NEG = { equals: 'does not equal', notEquals: 'equals', exists: 'is empty', notExists: 'is filled in', in: 'is not one of', contains: 'does not contain' };

const yesNo = (label) => ({ type: 'radio', label, options: [{ label: 'Show', value: true }, { label: 'Hide', value: false }] });

/** The editor field added to every component. */
export const showWhenField = () => ({
  type: 'object',
  label: 'Show this section only when… (leave alone to always show it)',
  objectFields: {
    mobile: yesNo('On phones (under 640px)'),
    tablet: yesNo('On tablets (640 to 1023px)'),
    desktop: yesNo('On desktops (1024px and up)'),
    personal: { type: 'radio', label: 'Personal link', options: [{ label: 'Everyone', value: 'any' }, { label: 'Only on a personal link', value: 'yes' }, { label: 'Only when it is not a personal link', value: 'no' }] },
    key: { type: 'select', label: 'Only when this personal-link value…', options: [{ label: 'No test', value: '' }, ...TOKEN_KEYS.map((k) => ({ label: k, value: k }))] },
    op: { type: 'select', label: '…is', options: TOKEN_OPS.map((o) => ({ label: { equals: 'equal to', notEquals: 'not equal to', exists: 'filled in', notExists: 'empty', in: 'one of (comma separated)', contains: 'containing' }[o] || o, value: o })) },
    value: { type: 'text', label: 'Value to compare with' },
    after: { type: 'text', label: 'Show from (date, e.g. 2026-12-24 or 2026-12-24T09:00:00Z)' },
    before: { type: 'text', label: 'Hide from (date)' },
  },
});

/** "Hidden when …" for the editor badge. */
export function hiddenWhen(sw) {
  const vis = visibilityOf(sw);
  if (!vis) return '';
  const parts = [];
  DEVICES.filter((d) => !(vis.devices || DEVICES).includes(d)).forEach((d) => parts.push(`viewed on ${d === 'mobile' ? 'a phone' : d === 'tablet' ? 'a tablet' : 'a desktop'}`));
  const list = vis.when ? (vis.when.all || [vis.when]) : [];
  list.forEach((c) => {
    if (c.key === 'personalLink') parts.push(c.value === 'true' ? 'it is not a personal link' : 'it is a personal link');
    else if (c.key === 'now') parts.push(c.op === 'after' ? `before ${c.value.slice(0, 16).replace('T', ' ')}` : `on or after ${c.value.slice(0, 16).replace('T', ' ')}`);
    else parts.push(`${c.key} ${NEG[c.op] || 'fails the test'}${['exists', 'notExists'].includes(c.op) ? '' : ` “${[].concat(c.value).join(', ')}”`}`);
  });
  return `Hidden when ${parts.join(' or ')}`;
}

function Inner({ render, props }) { return render(props); }

function Visible({ render, props }) {
  const page = usePage();
  const vis = visibilityOf(props.showWhen);
  if (!vis) return <Inner render={render} props={props} />;
  if (page.preview) {
    return <><p className="pk-vis-badge" role="note">{hiddenWhen(props.showWhen)}</p><Inner render={render} props={props} /></>;
  }
  if (vis.when && !isVisible({ when: vis.when }, { tokens: page.tokens || {}, personalLink: page.personalLink === true, now: page.now ?? Date.now() })) return null;
  if (!vis.devices) return <Inner render={render} props={props} />;
  const data = Object.fromEntries(DEVICES.filter((d) => !vis.devices.includes(d)).map((d) => [`data-hide-${d}`, '1']));
  return <div className="pk-vis" {...data}><Inner render={render} props={props} /></div>;
}

/** Adds the `showWhen` field and the render-time check to every component. */
export function withVisibility(components) {
  for (const comp of Object.values(components)) {
    const orig = comp.render;
    if (typeof orig !== 'function' || orig.__vis) continue;
    const wrapped = (props) => <Visible render={orig} props={props} />;
    wrapped.__vis = true;
    if (orig.__viewer) wrapped.__viewer = true;
    comp.render = wrapped;
    comp.fields = { ...(comp.fields || {}), showWhen: showWhenField() };
  }
  return components;
}
