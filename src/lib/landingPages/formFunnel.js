/**
 * Form abandonment, counters only. A form is "started" when its first field gets focus or input and "completed" on a
 * successful submit. Only the event KIND is ever sent: no field names, no values, no timing, nothing typed.
 */
export const FORM_START = 'form_start';
export const FORM_SUBMIT = 'form_submit';

/** Call `onStart()` (with no arguments) once, the first time any field of `form` is focused or typed in. Returns a cleanup function. */
export function watchFormStart(form, onStart) {
  if (!form || typeof form.addEventListener !== 'function') return () => {};
  let done = false;
  const fire = () => {
    if (done) return;
    done = true;
    cleanup();
    try { onStart?.(); } catch { /* analytics never breaks the form */ }
  };
  const cleanup = () => { form.removeEventListener('focusin', fire); form.removeEventListener('input', fire); };
  form.addEventListener('focusin', fire);
  form.addEventListener('input', fire);
  return cleanup;
}

/** Started / completed / abandoned with rates. Abandoned never goes below 0 (a submit can arrive from a visit that had no recorded start). */
export function funnelRates({ starts = 0, submits = 0 } = {}) {
  const s = Math.max(0, Number(starts) || 0);
  const c = Math.max(0, Number(submits) || 0);
  const started = Math.max(s, c);
  const abandoned = Math.max(0, started - c);
  const pct = (n) => (started ? Math.round((n / started) * 1000) / 10 : 0);
  return { started, completed: c, abandoned, completedRate: pct(c), abandonedRate: pct(abandoned) };
}
