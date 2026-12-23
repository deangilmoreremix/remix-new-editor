/**
 * Countdown to one real deadline (the only sales block the website-to-page flow needs; OpenHiggsBolt's packages, calculator and proposal blocks are not ported). The data rules live in
 * The clock rules live in ../enhance/sales.js (countdownState); this file draws it.
 */
import { useEffect, useState } from 'react';
import { countdownState, sanitizePackages, formatPrice } from '../enhance/sales.js';
import { useTokens, SafeLink } from './components.jsx';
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

const lines = (v) => (Array.isArray(v) ? v : String(v || '').split(/\r?\n/)).map((x) => String(x).trim()).filter(Boolean);
const yes = (v) => v === true || v === 'yes';

export function PackagesCard({ title, text, plans, highlightLabel = 'Most popular', offerLabel, offerEndsAt }) {
  const t = useTokens();
  const { preview, handlers } = usePage();
  const list = sanitizePackages((Array.isArray(plans) ? plans : []).map((p) => ({ ...p, features: lines(p?.features), highlighted: yes(p?.highlighted) })));
  if (!list.length) return preview ? <section className="pk-packages"><p>Add a plan with a name to show packages.</p></section> : null;
  return (
    <section className="pk-packages-wrap" aria-label={title ? t(title) : 'Packages'}>
      {title || text ? <div className="pk-textblock pk-textblock--center">{title ? <h2 className="pk-h2">{t(title)}</h2> : null}{text ? <p className="pk-lede">{t(text)}</p> : null}</div> : null}
      {offerEndsAt ? <div className="pk-textblock pk-textblock--center"><Countdown label={offerLabel} endsAt={offerEndsAt} /></div> : null}
      <div className="pk-packages">
        {list.map((p) => (
          <article key={p.id} className={`pk-pkg${p.highlighted ? ' pk-pkg--hot' : ''}`}>
            {p.highlighted ? <span className="pk-pkg-flag">{t(highlightLabel) || 'Most popular'}</span> : null}
            <h3>{t(p.name)}</h3>
            <p className="pk-pkg-price">{formatPrice(p)}</p>
            {p.terms ? <p className="pk-pkg-terms">{t(p.terms)}</p> : null}
            {p.features.length ? <ul>{p.features.map((f, i) => <li key={i}>{t(f)}</li>)}</ul> : null}
            {p.url
              ? <SafeLink className={`pk-btn ${p.highlighted ? 'pk-btn--primary' : 'pk-btn--secondary'}`} href={p.url} onClick={() => { if (!preview) { handlers.onCta?.(); handlers.onInteraction?.('package', { id: p.id }); } }}>{p.price == null ? 'Contact us' : `Choose ${t(p.name)}`}</SafeLink>
              : <a className={`pk-btn ${p.highlighted ? 'pk-btn--primary' : 'pk-btn--secondary'}`} href="#lead">{p.price == null ? 'Contact us' : 'Get in touch'}</a>}
          </article>
        ))}
      </div>
    </section>
  );
}
