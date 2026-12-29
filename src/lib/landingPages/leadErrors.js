/**
 * Visitor-facing text for a failed lead send. Never echoes server internals: only what the visitor can fix is said (the owner's own box labels for a
 * missing answer, the consent tick, a bad email address, too many attempts, no connection); everything else is the form's own failure line.
 * @param {{error?:string, code?:string, status?:number}} res @param {string} [fallback]
 */
export function leadErrorText(res, fallback = 'Could not send. Please try again.') {
  const err = String(res?.error ?? '');
  if (res?.code === 'CONSENT') return 'Please accept the consent notice to continue.';
  if (res?.code === 'MISSING_FIELD' || /^Please fill in/i.test(err)) return err.replace(/[<>]/g, '').slice(0, 160) || 'Please fill in the required boxes.';
  if (res?.status === 429 || res?.code === 'RATE_LIMITED' || /too many/i.test(err)) return 'Too many attempts. Please wait a few minutes and try again.';
  if (res?.code === 'BAD_EMAIL' || /valid email|doesn't look reachable/i.test(err)) return 'Please enter a valid email address.';
  if (res?.code === 'NETWORK') return 'Could not reach the server. Check your connection and try again; nothing is sent twice.';
  return fallback;
}
