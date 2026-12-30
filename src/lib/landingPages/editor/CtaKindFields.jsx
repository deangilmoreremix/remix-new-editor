import React from 'react';
import { CTA_KIND_LIST } from '../enhance/ctaKinds.js';
import { kindPatch, kindError, kindPlaceholder, storeDestination } from './ctaKindPicker.js';

const input = { width: '100%', boxSizing: 'border-box', padding: '6px 8px', borderRadius: 6, border: '1px solid #cbd5e1', font: 'inherit' };
const btn = { padding: '4px 8px', borderRadius: 6, border: '1px solid #cbd5e1', background: '#f8fafc', cursor: 'pointer', font: 'inherit' };
const lab = { display: 'block', fontSize: 12, fontWeight: 600, margin: '6px 0 2px' };

/** The button-type dropdown plus the inline destination error. Presentational: the parent owns the item. */
export function CtaKindPicker({ id = 'cta', kind = '', url = '', onPick }) {
  const err = kindError(kind, url);
  return (
    <div>
      <label htmlFor={`${id}-kind`} style={lab}>Button type</label>
      <select id={`${id}-kind`} data-cta-kind style={input} value={kind || ''} onChange={(e) => onPick(e.target.value)}>
        <option value="">Custom</option>
        {CTA_KIND_LIST.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}
      </select>
      {err ? <p role="alert" id={`${id}-err`} data-cta-error style={{ color: '#b91c1c', fontSize: 12, margin: '4px 0 0' }}>{err}</p> : null}
    </div>
  );
}

/** One button row: type, text, destination (validated for the type) and style. */
export function CtaButtonRow({ id, item, onChange, onRemove }) {
  const err = kindError(item.ctaKind, item.url);
  return (
    <div style={{ border: '1px solid #e2e8f0', borderRadius: 8, padding: 8, marginBottom: 8 }}>
      <CtaKindPicker id={id} kind={item.ctaKind} url={item.url} onPick={(k) => onChange({ ...item, ...kindPatch(item, k) })} />
      <label htmlFor={`${id}-label`} style={lab}>Text</label>
      <input id={`${id}-label`} style={input} value={item.label || ''} maxLength={60} onChange={(e) => onChange({ ...item, label: e.target.value })} />
      <label htmlFor={`${id}-url`} style={lab}>Link (https, mailto: or tel:)</label>
      <input id={`${id}-url`} style={input} value={item.url || ''} maxLength={2048} placeholder={kindPlaceholder(item.ctaKind)} aria-invalid={err ? 'true' : undefined} aria-describedby={err ? `${id}-err` : undefined} onChange={(e) => onChange({ ...item, url: e.target.value })} onBlur={() => { const v = storeDestination(item.ctaKind, item.url); if (v !== (item.url || '')) onChange({ ...item, url: v }); }} />
      <label htmlFor={`${id}-style`} style={lab}>Style</label>
      <select id={`${id}-style`} style={input} value={item.style || 'secondary'} onChange={(e) => onChange({ ...item, style: e.target.value })}>
        <option value="primary">Primary</option>
        <option value="secondary">Secondary</option>
      </select>
      <button type="button" style={{ ...btn, marginTop: 6 }} onClick={onRemove}>Remove button</button>
    </div>
  );
}

/** Editor field for a list of buttons (Hero, text-and-buttons card): each row can take one of the eight kinds. Saved buttons keep their shape ("Custom"). */
export function ctaButtonsField(label = 'Buttons') {
  return {
    type: 'custom',
    label,
    render: ({ value, onChange, name }) => {
      const list = Array.isArray(value) ? value : [];
      const set = (i, next) => onChange(list.map((x, k) => (k === i ? next : x)));
      return (
        <div>
          <span style={{ ...lab, marginTop: 0 }}>{label}</span>
          {list.map((b, i) => <CtaButtonRow key={i} id={`${name || 'buttons'}-${i}`} item={b || {}} onChange={(n) => set(i, n)} onRemove={() => onChange(list.filter((_, k) => k !== i))} />)}
          <button type="button" style={btn} disabled={list.length >= 6} onClick={() => onChange([...list, { label: 'Button', url: '', style: 'secondary' }])}>+ Add a button</button>
        </div>
      );
    },
  };
}

// Reads the selected section's link through the editor's store; loaded on demand so the public page never pulls the editor in.
const WithUrl = React.lazy(() => import('./CtaBarKindPicker.jsx'));
function CtaBarKind({ value, onChange, name }) {
  return <React.Suspense fallback={<CtaKindPicker id={name || 'ctabar'} kind={value} url="" onPick={onChange} />}><WithUrl value={value} onChange={onChange} name={name} /></React.Suspense>;
}
/** Editor field for the bottom bar's button type; resolveCtaBar then fills the text. Editor only. */
export const ctaBarKindField = { type: 'custom', label: 'Button type', render: (p) => <CtaBarKind {...p} /> };

/** component resolveData: when the button type changes, fill the text (an owner's own text is kept) and clear a destination that does not fit. */
export const resolveCtaBar = ({ props }, { changed } = {}) => (changed?.ctaKind ? { props: { ...props, ...kindPatch(props, props.ctaKind) } } : { props });
