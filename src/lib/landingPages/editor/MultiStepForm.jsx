/**
 * Multi-step lead form: one step at a time, a progress bar, Back / Next, conditional questions, and the browser's own
 * Constraint Validation API for each step. Used by the page component "Multi-step form" and by a timed form over the video.
 *
 * Submission goes through the existing lead path (props.onSubmit -> handlers.onLead -> submitPageLead -> lead-capture), so there is
 * no second lead store, and answers are keyed like every other page form so the owner's score rules apply. Funnel: the existing
 * form_start (first touch) and form_submit (success) events, plus one counter-only "step reached" interaction per step. No value
 * is ever sent in an analytics event.
 */
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { watchFormStart } from '../formFunnel.js';
import {
  sanitizeFormDef, activeSteps, visibleQuestions, validateStep, checkQuestion, firstInvalidStep, progressPct, leadAnswers, personalThanks,
} from '../interactive/forms.js';

const box = { display: 'grid', gap: 6, margin: '0 0 14px' };
const FIELD = { width: '100%', boxSizing: 'border-box', padding: '10px 12px', borderRadius: 8, border: '1px solid rgba(100,116,139,.55)', font: 'inherit', background: 'rgba(255,255,255,.96)', color: '#0f172a', minHeight: 44 };

export function MultiStepFormView({ def: rawDef, tokens = {}, onSubmit, onStart, onStep, onClose, preview = false, closeLabel = 'Skip' }) {
  const def = useMemo(() => sanitizeFormDef(rawDef), [rawDef]);
  const uid = useId().replace(/[^A-Za-z0-9_-]/g, '');
  const formRef = useRef(null);
  const headingRef = useRef(null);
  const [values, setValues] = useState({});
  const [index, setIndex] = useState(0);
  const [errors, setErrors] = useState({});
  const [status, setStatus] = useState('idle'); // idle | sending | done | error
  const [message, setMessage] = useState('');
  const reached = useRef(new Set());

  const steps = activeSteps(def, values);
  const at = Math.min(index, Math.max(0, steps.length - 1));
  const step = steps[at];
  const last = at >= steps.length - 1;

  useEffect(() => (preview || !formRef.current ? undefined : watchFormStart(formRef.current, () => onStart?.())), [preview, status]);
  useEffect(() => {
    if (!step || preview || reached.current.has(step.id)) return;
    reached.current.add(step.id);
    onStep?.(at + 1, step.id);
  }, [step?.id]);
  useEffect(() => { if (status === 'idle') headingRef.current?.focus?.({ preventScroll: true }); }, [at]);

  if (!def || !step) return null;

  const set = (id, v) => { setValues((p) => ({ ...p, [id]: v })); setErrors((p) => { if (!p[id]) return p; const n = { ...p }; delete n[id]; return n; }); };

  /** Run the browser's Constraint Validation API over this step's controls; our rules are set as custom validity so one source of truth shows in the native bubble. */
  const checkStep = () => {
    const result = validateStep(def, step, values);
    const fs = formRef.current?.querySelector(`[data-step="${step.id}"]`);
    let firstBad = null;
    fs?.querySelectorAll('[data-q]').forEach((el) => {
      const msg = result.errors[el.getAttribute('data-q')] || '';
      el.setCustomValidity?.(msg);
      if (!firstBad && el.checkValidity && !el.checkValidity()) firstBad = el;
    });
    setErrors(result.errors);
    if (firstBad) { firstBad.reportValidity?.(); firstBad.focus?.({ preventScroll: true }); }
    return result.valid && !firstBad;
  };

  const next = () => { if (checkStep()) setIndex(at + 1); };
  const back = () => { setErrors({}); setIndex(Math.max(0, at - 1)); };

  const submit = async (e) => {
    e.preventDefault();
    if (!last) { next(); return; }
    if (!checkStep()) return;
    const bad = firstInvalidStep(def, values); // a hidden step's answers can no longer be wrong, but never send an invalid lead
    if (bad >= 0) { setIndex(bad); return; }
    if (preview) { setMessage('Preview only: nothing is sent.'); return; }
    setStatus('sending'); setMessage('');
    const res = await (onSubmit?.(leadAnswers(def, values)) ?? { error: 'Form is not available' });
    if (res?.error) { setStatus('error'); setMessage('Could not send. Please try again.'); return; }
    setStatus('done');
  };

  if (status === 'done') {
    return (
      <div className="pk-msf pk-msf--done" role="status" aria-live="polite">
        <p className="pk-msf-thanks">{personalThanks(def, values, tokens)}</p>
        {onClose ? <button type="button" className="pk-btn pk-btn--primary" onClick={onClose}>Continue</button> : null}
      </div>
    );
  }

  const visible = visibleQuestions(def, step, values);
  return (
    <form ref={formRef} className="pk-msf" onSubmit={submit} noValidate aria-label={def.title || 'Form'} data-testid="msf">
      {def.title ? <h3 className="pk-msf-title">{def.title}</h3> : null}
      <div className="pk-msf-progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progressPct(at, steps.length)} aria-label={`Step ${at + 1} of ${steps.length}`}>
        <div className="pk-msf-bar" style={{ width: `${progressPct(at, steps.length)}%` }} />
      </div>
      <p className="pk-msf-count">Step {at + 1} of {steps.length}</p>
      <fieldset className="pk-msf-step" data-step={step.id} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
        <legend ref={headingRef} tabIndex={-1} className="pk-msf-legend">{step.title || `Step ${at + 1}`}</legend>
        {visible.map((q) => {
          const id = `${uid}-${q.id}`;
          const v = values[q.id] ?? '';
          const err = errors[q.id];
          const common = { id, 'data-q': q.id, required: q.required, 'aria-invalid': err ? 'true' : undefined, 'aria-describedby': err ? `${id}-err` : undefined };
          let control;
          if (q.type === 'textarea') control = <textarea {...common} style={{ ...FIELD, minHeight: 88 }} rows={3} maxLength={1000} placeholder={q.placeholder} value={v} onChange={(e) => set(q.id, e.target.value)} />;
          else if (q.type === 'select') control = <select {...common} style={FIELD} value={v} onChange={(e) => set(q.id, e.target.value)}><option value="">{q.placeholder || 'Choose one'}</option>{q.options.map((o) => <option key={o} value={o}>{o}</option>)}</select>;
          else if (q.type === 'radio') control = (
            <div role="radiogroup" aria-labelledby={`${id}-l`} style={{ display: 'grid', gap: 6 }}>
              {q.options.map((o, i) => (
                <label key={o} style={{ display: 'flex', gap: 8, alignItems: 'center', minHeight: 44 }}>
                  <input type="radio" name={id} value={o} checked={v === o} data-q={q.id} required={q.required} {...(i === 0 ? { id } : {})} onChange={() => set(q.id, o)} /> {o}
                </label>
              ))}
            </div>
          );
          else if (q.type === 'checkbox') control = <label style={{ display: 'flex', gap: 8, alignItems: 'center', minHeight: 44 }}><input {...common} type="checkbox" checked={v === 'Yes'} onChange={(e) => set(q.id, e.target.checked ? 'Yes' : '')} /> {q.label}</label>;
          else control = <input {...common} style={FIELD} type={q.type === 'email' ? 'email' : q.type === 'tel' ? 'tel' : 'text'} maxLength={200} placeholder={q.placeholder} autoComplete={q.type === 'email' ? 'email' : q.type === 'tel' ? 'tel' : 'off'} value={v} onChange={(e) => set(q.id, e.target.value)} />;
          return (
            <div key={q.id} style={box} className="pk-msf-q" data-question={q.id}>
              {q.type === 'checkbox' ? null : <label id={`${id}-l`} htmlFor={id} className="pk-msf-label">{q.label}{q.required ? <span aria-hidden="true"> *</span> : null}</label>}
              {control}
              {err ? <span id={`${id}-err`} role="alert" className="pk-msf-error">{err}</span> : null}
            </div>
          );
        })}
      </fieldset>
      {message ? <p role="status" className="pk-msf-status">{message}</p> : null}
      <div className="pk-msf-nav" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {at > 0 ? <button type="button" className="pk-btn pk-btn--secondary" onClick={back}>Back</button> : null}
        {onClose && at === 0 ? <button type="button" className="pk-btn pk-btn--secondary" onClick={onClose}>{closeLabel}</button> : null}
        <button type="submit" className="pk-btn pk-btn--primary" disabled={status === 'sending'}>{last ? (status === 'sending' ? 'Sending…' : def.submitLabel) : 'Next'}</button>
      </div>
    </form>
  );
}

export { checkQuestion };
