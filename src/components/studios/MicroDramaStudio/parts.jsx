'use client';

// Small pieces shared by the project steps.
import React, { useEffect, useState } from 'react';
import { CONTROL_BTN } from './ui.js';
import { FIELD, SECTION_LABEL } from './options.js';

export function Button({ children, help, ...props }) {
  return (
    <button type="button" data-help-text={help} {...props} className={`${CONTROL_BTN} text-xs font-bold text-white self-start`}>
      {children}
    </button>
  );
}

export function price({ total, items, unpriced }) {
  const count = `${items} ${items === 1 ? 'item' : 'items'}`;
  if (total == null) return `Cost unknown for ${count}`;
  return `About $${total.toFixed(total < 0.1 ? 4 : 2)} for ${count}${unpriced ? `, plus ${unpriced} without a price` : ''}`;
}

/** A paid action: the first click only asks for the cost, "Confirm" runs it. */
export function PaidButton({ studio, action, ids, extra, label, disabled, warning }) {
  const [quote, setQuote] = useState(null);
  const [asking, setAsking] = useState(false);
  // A quote is only good for the project it was made for.
  const shown = quote && quote.project === studio.project ? quote : null;
  async function ask() {
    setAsking(true);
    try {
      setQuote(await studio.estimate(action, ids));
    } catch (e) {
      setQuote({ total: null, items: ids?.length, failed: e.message, project: studio.project });
    } finally {
      setAsking(false);
    }
  }
  if (!shown) {
    return <Button help="Shows the cost first. Nothing is charged until you confirm." disabled={disabled || studio.running || asking} onClick={ask}>{asking ? 'Checking cost…' : label}</Button>;
  }
  return (
    <span className="flex flex-wrap items-center gap-2" role="group" aria-label={label}>
      {warning && <span className="text-xs text-red-300" role="alert">{warning}</span>}
      <span className="text-xs text-white/70">{shown.failed ? `Cost unknown: ${shown.failed}` : shown.items === 0 ? 'Nothing left to do' : price(shown)}</span>
      {shown.items !== 0 && (
        <Button help="Runs it now on your MuAPI key." disabled={studio.running} onClick={() => { setQuote(null); studio.run(action, { ids, ...extra }); }}>Confirm: {label}</Button>
      )}
      <Button help="Closes without running anything." onClick={() => setQuote(null)}>Cancel</Button>
    </span>
  );
}

/** A text box that saves when you leave it, and only if it changed. */
export function Field({ label, value = '', onSave, rows, disabled, maxLength }) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  const Tag = rows ? 'textarea' : 'input';
  return (
    <label className="flex flex-col gap-1">
      <span className={SECTION_LABEL}>{label}</span>
      <Tag rows={rows} className={FIELD} value={draft} disabled={disabled} maxLength={maxLength}
        onChange={(e) => setDraft(e.target.value)} onBlur={() => { if (draft !== value) onSave(draft); }} />
    </label>
  );
}

export function Select({ label, value, options, onSave, disabled }) {
  return (
    <label className="flex flex-col gap-1">
      <span className={SECTION_LABEL}>{label}</span>
      <select className={FIELD} value={value ?? ''} disabled={disabled} onChange={(e) => onSave(e.target.value)}>
        {options.map((o) => <option key={o.id} value={o.id} className="bg-[#0a0a0a]">{o.label}</option>)}
      </select>
    </label>
  );
}

export function Failure({ item }) {
  return item.status === 'failed' ? <p className="text-xs text-red-300 break-words" role="alert">Failed: {item.error || 'no reason given'}</p> : null;
}

export function Media({ url, kind, label }) {
  const [broken, setBroken] = useState('');
  if (!url) return null;
  if (broken === url) return <p className="text-xs text-red-300">{label} could not be loaded. Reload the project to try again.</p>;
  const props = { src: url, onError: () => setBroken(url), 'aria-label': label };
  if (kind === 'image') return <img {...props} alt={label} className="w-full max-h-48 object-contain rounded-lg bg-black" />;
  if (kind === 'audio') return <audio {...props} controls preload="metadata" className="w-full" />;
  return <video {...props} controls playsInline preload="metadata" className="w-full max-h-64 rounded-lg bg-black" />;
}

export const Empty = ({ children }) => <p className="text-xs text-white/40">{children}</p>;
