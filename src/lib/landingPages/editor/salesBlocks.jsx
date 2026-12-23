/**
 * Countdown to one real deadline (the only sales block the website-to-page flow needs; OpenHiggsBolt's packages, calculator and proposal blocks are not ported). The data rules live in
 * The clock rules live in ../enhance/sales.js (countdownState); this file draws it.
 */
import { useEffect, useState } from 'react';
import { countdownState } from '../enhance/sales.js';
import { useTokens } from './components.jsx';
import { usePage } from './context.js';


/** Ticks once a second after mount (never on the server, so the HTML matches the first client render). */
function useNow(active) {
  const [now, setNow] = useState(null);
  useEffect(() => {
    if (!active) return undefined;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [active]);
  return now;
}

const pad = (n) => String(n).padStart(2, '0');

export function Countdown({ label, endsAt, expiredText }) {
  const t = useTokens();
  const { now: pageNow } = usePage();
  const enabled = !!String(endsAt || '').trim();
  const now = useNow(enabled);
  const st = countdownState({ enabled, endsAt }, now ?? Date.now());
  if (st.state === 'off') return null;
  // Before the clock starts ticking (server HTML, first paint) the page's own time decides: a deadline that has already passed never shows "ends soon".
  if (now === null && Number.isFinite(pageNow) && countdownState({ enabled, endsAt }, pageNow).state === 'expired') return <p className="pk-count-wrap" role="status">{t(expiredText) || 'This offer has ended'}</p>;
  if (now === null) return <p className="pk-count-wrap"><span className="pk-count">{label ? t(label) : 'Offer ends soon'}</span></p>;
  if (st.state === 'expired') return <p className="pk-count-wrap" role="status">{t(expiredText) || st.label}</p>;
  const p = st.parts;
  return (
    <p className="pk-count-wrap">
      {label ? <span>{t(label)} </span> : null}
      <span className="pk-count" role="timer">{p.days ? `${p.days}d ` : ''}{pad(p.hours)}:{pad(p.minutes)}:{pad(p.seconds)}</span>
      {st.when ? <small> (until {st.when})</small> : null}
    </p>
  );
}
