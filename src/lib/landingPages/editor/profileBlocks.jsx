/**
 * Sections for facts discovered on a business's own website and approved by its owner (see enhance/profilePatch.js). Ported from OpenHiggsBolt puck/profileBlocks.jsx for the remix editor:
 *
 *   ProfileCards   products, services, team, events or ratings as cards (picture, title, text, one short fact, link)
 *   ImageGallery   the business's own pictures: a grid, a carousel or a masonry layout, lazy loaded, with a keyboard-operable lightbox
 *   FaqSection     approved questions and answers as a native disclosure list (details / summary: readable and operable without any script)
 *
 * Both are ordinary Puck components: every visible string, picture and link is a prop with a field in config.jsx, the
 * published page renders them through the same config, text is rendered as React text (escaped), links go through
 * SafeLink (http, https, mailto, tel) and pictures through safeImageUrl. Nothing here reads HTML, CSS or scripts.
 */
import { useEffect, useRef, useState } from 'react';
import { SafeLink, useTokens, Icon } from './components.jsx';
import { Countdown } from './salesBlocks.jsx';
import { answerParts } from '../enhance/profileBlocks.js';
import { revealEmail } from '../enhance/contactSections.js';
import { ICON_PATHS } from '../siteIcons.js';
import { safeImageUrl } from '../templates.js';

const asList = (v) => (Array.isArray(v) ? v : []);

function Picture({ src, alt }) {
  const url = safeImageUrl(src);
  if (!url) return null;
  const attrs = { loading: 'lazy', decoding: 'async' };   // remix has no per-page image registry: every business picture loads lazily
  // A picture that fails to load is hidden, never shown as a broken-image box.
  return <img className="pk-pcard-img" src={url} alt={alt || ''} {...attrs} onError={(e) => { e.currentTarget.style.display = 'none'; }} />;
}

/** @param {{role?:string, title?:string, text?:string, items?:any[]}} props */
const off = (v) => v === 'no' || v === false;
export function ProfileCards({ role = 'services', title = '', text = '', items, showImage, showPrice, showDescription, showLink }) {
  const t = useTokens();
  const cards = asList(items);
  if (!cards.length && !title) return null;
  return (
    <section className={`pk-pcards pk-pcards--${String(role).replace(/[^a-z]/g, '')}`}>
      {title || text ? <header className="pk-pcards-head">{title ? <h2 className="pk-h2">{t(title)}</h2> : null}{text ? <p className="pk-lede">{t(text)}</p> : null}</header> : null}
      <ul className="pk-pcards-list">
        {cards.map((c, i) => (
          <li key={i} className="pk-pcard">
            {off(showImage) ? null : safeImageUrl(t(c.image)) ? <Picture src={t(c.image)} alt={t(c.imageAlt)} /> : (c.icon && ICON_PATHS[c.icon] ? <span className="pk-pcard-icon" aria-hidden="true"><Icon name={c.icon} /></span> : null)}
            <div className="pk-pcard-body">
              {c.title ? <h3 className="pk-card-title">{t(c.title)}</h3> : null}
              {!off(showPrice) && (c.meta || c.offerMeta) ? <p className="pk-pcard-meta">{t([c.meta, c.offerMeta].filter(Boolean).join(' · '))}</p> : null}
              {!off(showDescription) && c.text ? <p className="pk-card-text">{t(c.text)}</p> : null}
              {role === 'offers' && /^\d{4}-\d{2}-\d{2}$/.test(String(c.validUntil || '')) ? <Countdown label="Ends in" endsAt={`${c.validUntil}T23:59:59Z`} expiredText="This offer has ended" /> : null}   {/* a clock only for a real published end date */}
              {!off(showLink) && c.url ? <SafeLink className="pk-btn pk-btn--secondary pk-pcard-link" href={c.url}>{t(c.linkLabel) || 'Learn more'}</SafeLink> : null}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

const FOCUSABLE = 'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])';
const reducedMotion = () => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Full-size viewer: a modal dialog with the focus kept inside it, Escape to close, the arrow keys (and a swipe) to move, and the focus given back to the picture that opened it. */
function Lightbox({ pics, index, onIndex, onClose, label }) {
  const box = useRef(null);
  const touch = useRef(null);
  const go = (d) => onIndex((index + d + pics.length) % pics.length);
  useEffect(() => {
    const was = document.activeElement;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    box.current?.querySelector('[data-lightbox-close]')?.focus();
    return () => { document.body.style.overflow = overflow; if (was && typeof was.focus === 'function') was.focus(); };
  }, []);
  const onKey = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); onClose(); return; }
    if (e.key === 'ArrowRight') { e.preventDefault(); go(1); return; }
    if (e.key === 'ArrowLeft') { e.preventDefault(); go(-1); return; }
    if (e.key !== 'Tab') return;
    const nodes = [...(box.current?.querySelectorAll(FOCUSABLE) || [])];
    if (!nodes.length) return;
    const first = nodes[0]; const end = nodes[nodes.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); end.focus(); } else if (!e.shiftKey && document.activeElement === end) { e.preventDefault(); first.focus(); }
  };
  const p = pics[index];
  if (!p) return null;
  return (
    <div className="pk-lightbox" role="dialog" aria-modal="true" aria-label={label || 'Picture viewer'} ref={box} onKeyDown={onKey} data-lightbox
      onTouchStart={(e) => { touch.current = e.touches[0]?.clientX ?? null; }}
      onTouchEnd={(e) => { const x0 = touch.current; touch.current = null; const x1 = e.changedTouches[0]?.clientX; if (x0 == null || x1 == null || pics.length < 2) return; if (Math.abs(x1 - x0) > 40) go(x1 < x0 ? 1 : -1); }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <button type="button" className="pk-lightbox-btn pk-lightbox-close" data-lightbox-close onClick={onClose} aria-label="Close the picture viewer">Close</button>
      <figure className="pk-lightbox-fig">
        <img src={p.src} alt={p.alt} className="pk-lightbox-img" />
        <figcaption className="pk-lightbox-cap" aria-live="polite">{p.caption || p.alt}<span className="pk-lightbox-count"> ({index + 1} of {pics.length})</span></figcaption>
      </figure>
      {pics.length > 1 ? (
        <>
          <button type="button" className="pk-lightbox-btn pk-lightbox-prev" data-lightbox-prev onClick={() => go(-1)} aria-label="Previous picture">Previous</button>
          <button type="button" className="pk-lightbox-btn pk-lightbox-next" data-lightbox-next onClick={() => go(1)} aria-label="Next picture">Next</button>
        </>
      ) : null}
    </div>
  );
}

/** @param {{title?:string, images?:any[], layout?:string, lightbox?:string, total?:number}} props */
export function ImageGallery({ title = '', images, layout = 'grid', lightbox = 'yes', total = 0 }) {
  const t = useTokens();
  const [gone, setGone] = useState(() => new Set());   // pictures that failed to load: hidden, never a broken-image box
  const [open, setOpen] = useState(-1);
  const track = useRef(null);
  const mode = ['carousel', 'masonry'].includes(layout) ? layout : 'grid';
  const zoom = lightbox !== 'no' && lightbox !== false;
  const all = asList(images).map((i) => ({ src: safeImageUrl(t(i?.src)), alt: String(t(i?.alt) || '').trim(), caption: String(t(i?.caption) || '').trim(), width: Number(i?.width) || 0, height: Number(i?.height) || 0 })).filter((i) => i.src);
  const pics = all.filter((p) => !gone.has(p.src)).map((p) => ({ ...p, alt: p.alt || p.caption || String(t(title) || '') || 'Picture' }));   // a picture always has a description
  if (!pics.length) return null;
  const hide = (src) => setGone((g) => (g.has(src) ? g : new Set([...g, src])));
  const m = Number(total) || 0;
  const scroll = (d) => { const el = track.current; if (el) el.scrollBy({ left: d * el.clientWidth * 0.9, behavior: reducedMotion() ? 'auto' : 'smooth' }); };
  const pic = (p, i) => {
    const img = <img className="pk-gallery-img" src={p.src} alt={p.alt} loading="lazy" decoding="async" {...(p.width && p.height ? { width: p.width, height: p.height } : {})} style={p.width && p.height ? { aspectRatio: `${p.width} / ${p.height}` } : undefined} onError={() => hide(p.src)} />;
    return zoom ? <a className="pk-gallery-open" href={p.src} aria-haspopup="dialog" onClick={(e) => { e.preventDefault(); setOpen(i); }}>{img}</a> : img;
  };
  return (
    <section className={`pk-gallery pk-gallery--${mode}`}>
      {title ? <h2 className="pk-h2">{t(title)}</h2> : null}
      {mode === 'carousel' ? <div className="pk-gallery-nav"><button type="button" className="pk-btn pk-btn--secondary" data-gallery-prev onClick={() => scroll(-1)} aria-label="Scroll the pictures back">Back</button><button type="button" className="pk-btn pk-btn--secondary" data-gallery-next onClick={() => scroll(1)} aria-label="Scroll the pictures forward">Forward</button></div> : null}
      <div className="pk-gallery-box">
        <ul className="pk-gallery-grid" ref={track} {...(mode === 'carousel' ? { tabIndex: 0, 'aria-label': title ? `${t(title)} (scrollable)` : 'Pictures (scrollable)' } : {})}>
          {pics.map((p, i) => (
            <li key={p.src} className={`pk-gallery-item${p.width && p.height && p.height > p.width * 1.2 ? ' pk-gallery-item--tall' : ''}`}>
              {pic(p, i)}
              {p.caption ? <small className="pk-gallery-cap">{p.caption}</small> : null}
            </li>
          ))}
        </ul>
      </div>
      {m > pics.length ? <p className="pk-gallery-more" data-gallery-count>Showing {pics.length} of {m} pictures</p> : null}
      {zoom && open >= 0 && open < pics.length ? <Lightbox pics={pics} index={open} onIndex={setOpen} onClose={() => setOpen(-1)} label={title ? `${t(title)}: picture viewer` : 'Picture viewer'} /> : null}
    </section>
  );
}

/** @param {{title?:string, items?:any[], total?:number}} props */
export function FaqSection({ title = '', items, total = 0 }) {
  const t = useTokens();
  const rows = asList(items).map((f) => ({ q: String(t(f?.q) || '').trim(), a: String(t(f?.a) || '').trim() })).filter((f) => f.q && f.a);
  if (!rows.length) return null;
  const m = Number(total) || 0;
  return (
    <section className="pk-faqs">
      {title ? <h2 className="pk-h2">{t(title)}</h2> : null}
      <div className="pk-faqs-list">
        {rows.map((f, i) => (
          <details key={i} className="pk-faq pk-faq--section">
            <summary>{f.q}</summary>
            <p>{answerParts(f.a).map((x, j) => (x.href ? <a key={j} href={x.href} target="_blank" rel="noopener noreferrer nofollow ugc">{x.text}</a> : <span key={j}>{x.text}</span>))}</p>
          </details>
        ))}
      </div>
      {m > rows.length ? <p className="pk-faqs-more" data-faq-count>Showing {rows.length} of {m} questions</p> : null}
    </section>
  );
}

// ---------------------------------------------------------------------------------------------------------------
// ContactDetails (VP-022): the business's own approved contact details. Text is React text (escaped); a link is only ever https, mailto: or tel:; an address links to a
// plain directions page (never an embedded map, so nothing from a third party loads before the visitor chooses it); an email can be click-to-reveal.

const safeHref = (v) => { const s = String(v ?? '').trim(); return s.length <= 2048 && (/^https:\/\/[^\s"'<>()\\`]+$/i.test(s) || /^mailto:[^\s"'<>()\\`,;?]+@[^\s"'<>()\\`,;?]+$/i.test(s) || /^tel:\+?\d{5,15}$/.test(s)) ? s : ''; };
function OutLink({ href, children, label }) {
  const h = safeHref(href);
  if (!h) return <span>{children}</span>;
  const web = /^https:/i.test(h);
  return <a href={h} {...(web ? { target: '_blank', rel: 'noopener noreferrer' } : {})} {...(label ? { 'aria-label': label } : {})}>{children}{web ? <span className="pk-sr"> (opens in a new tab)</span> : null}</a>;
}

/** An email address that is shown only after a click: the page's data holds no readable address (the public route removes it), so a scraper reading the page finds none. */
function EmailReveal({ row }) {
  const [shown, setShown] = useState('');
  const address = () => revealEmail(row.enc) || String(row.text || '').trim();
  if (shown) return <a href={`mailto:${shown}`} data-contact-email>{shown}</a>;
  return <button type="button" className="pk-contact-reveal" data-contact-reveal aria-label={`Show the ${String(row.label || 'email').toLowerCase()} address`} onClick={() => { const a = address(); if (/^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+$/.test(a)) setShown(a); }}>Show email address</button>;
}

/** @param {{title?:string, name?:string, protect?:string, items?:any[], total?:number}} props */
export function ContactDetails({ title = '', name = '', protect = 'no', items }) {
  const t = useTokens();
  const rows = asList(items).filter((r) => r && r.kind && (r.text || r.label || r.enc));
  if (!rows.length) return null;
  const guard = protect === 'yes';
  const plain = rows.filter((r) => !['location', 'social'].includes(r.kind));
  const places = rows.filter((r) => r.kind === 'location');
  const social = rows.filter((r) => r.kind === 'social');
  return (
    <section className="pk-contact" data-contact-details aria-label={title ? undefined : 'Contact details'}>
      {title ? <h2 className="pk-h2">{t(title)}</h2> : null}
      {name ? <p className="pk-contact-name" data-contact-name>{t(name)}</p> : null}
      {plain.length ? (
        <dl className="pk-contact-list">
          {plain.map((r, i) => (
            <div key={i} className={`pk-contact-row pk-contact-row--${r.kind}`}>
              <dt>{t(r.label) || r.kind}</dt>
              <dd>
                {r.kind === 'email' && guard ? <EmailReveal row={r} />
                  : r.kind === 'phone' || r.kind === 'email' ? <OutLink href={r.to}>{t(r.text)}</OutLink>
                    : r.kind === 'page' || r.kind === 'form' ? <OutLink href={r.to}>{t(r.text) || t(r.label)}</OutLink>
                      : r.kind === 'address' ? <><span className="pk-contact-addr">{t(r.text)}</span>{safeHref(r.to) ? <> <OutLink href={r.to} label={`Get directions to ${String(t(r.text)).slice(0, 80)}`}>Get directions</OutLink></> : null}</>
                        : <span className="pk-contact-hours">{t(r.text)}</span>}
              </dd>
            </div>
          ))}
        </dl>
      ) : null}
      {places.length ? (
        <div className="pk-contact-places" data-contact-locations>
          <h3 className="pk-h3">Our locations</h3>
          <ul className="pk-contact-locs">
            {places.map((r, i) => (
              <li key={i} className="pk-contact-loc" data-contact-location>
                <h4 className="pk-contact-loc-name">{t(r.label)}{r.note ? <span className="pk-contact-badge">{t(r.note)}</span> : null}</h4>
                {r.text ? <p className="pk-contact-addr">{t(r.text)}</p> : null}
                {r.hours ? <p className="pk-contact-hours">{t(r.hours)}</p> : null}
                {r.dial && r.phoneText ? <p><OutLink href={`tel:${String(r.dial).replace(/[^+\d]/g, '')}`}>{t(r.phoneText)}</OutLink></p> : null}
                {safeHref(r.to) ? <p><OutLink href={r.to} label={`Get directions to ${String(t(r.label)).slice(0, 80)}`}>Get directions</OutLink></p> : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {social.length ? <ul className="pk-contact-social" aria-label="Find us online">{social.map((r, i) => <li key={i}><OutLink href={r.to}>{t(r.label)}</OutLink></li>)}</ul> : null}
    </section>
  );
}
