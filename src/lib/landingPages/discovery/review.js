/**
 * The discovery REVIEW screen (VP-003 .. VP-025), vanilla DOM. The owner decides what may reach the page: nothing is ticked for them.
 *
 *   const r = renderDiscoveryReview(profile, { onChange(next) {...}, doc });  // r.el is the screen; r.setProfile(next) redraws
 *
 * Every change goes through the pure functions of ../enhance/businessProfile.js (approveProfile, editItem, removeItem, editOffer,
 * editFaq, editVideo, setVideoRights, editContact, confirmOwnAddress, setTestimonialPermission...), so what is stored is what the
 * page logic (approvedView) later reads. Unapproved, rejected and broken things never reach a page.
 */
import {
  approveProfile, editBusinessField, editItem, removeItem, editOffer, editFaq, editVideo, setVideoRights, editContact, confirmOwnAddress,
  needsOwnConfirmation, setTestimonialPermission, validateBusinessField, RIGHTS, assetCategoryCounts, ASSET_CATEGORIES,
} from '../enhance/businessProfile.js';
import { featuredCandidates, sanitizeFeatured } from '../enhance/featuredItem.js';
import { createTip } from '../tip.js';

const RIGHTS_LABEL = { unreviewed: 'Not decided', owned: 'I own it', licensed: 'I have a licence', third_party: 'Belongs to someone else', rejected: 'Do not use' };
const list = (v) => (Array.isArray(v) ? v : []);

/** An item with its approval turned off (approveProfile only ever turns it on). */
const setApproved = (profile, coll, id, on) => ({ ...profile, [coll]: list(profile[coll]).map((it) => (it.id === id ? { ...it, approved: on === true } : it)) });
const setAsset = (profile, id, patch) => ({ ...profile, assets: list(profile.assets).map((a) => (a.id === id ? { ...a, ...patch } : a)), manual: { ...(profile.manual || {}), [`assets.${id}`]: true } });

export const REVIEW_SECTIONS = ['business', 'services', 'products', 'offers', 'pictures', 'logos', 'videos', 'contacts', 'locations', 'testimonials', 'faqs', 'brand', 'featured'];

export function renderDiscoveryReview(initial, { onChange = () => {}, doc = globalThis.document } = {}) {
  let profile = initial;
  const root = doc.createElement('div');
  root.dataset.discoveryReview = '';
  root.className = 'space-y-5 text-sm text-white';

  const el = (tag, cls = '', text = '') => { const n = doc.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; };
  const INPUT = 'rounded-lg border border-white/10 bg-white/5 px-2 py-1 text-sm text-white';
  const BTN = 'rounded-lg border border-white/15 px-2 py-1 text-xs font-semibold text-white hover:border-primary/60';
  const commit = (next) => { profile = next; onChange(next); draw(); };
  const btn = (label, fn, attrs = {}) => { const b = el('button', BTN, label); b.type = 'button'; Object.entries(attrs).forEach(([k, v]) => b.setAttribute(k, v)); b.addEventListener('click', fn); return b; };
  const field = (value, onSave, { label = '', type = 'text', attrs = {} } = {}) => {
    const i = el('input', INPUT); i.type = type; i.value = value ?? ''; if (label) i.setAttribute('aria-label', label);
    Object.entries(attrs).forEach(([k, v]) => i.setAttribute(k, v));
    i.addEventListener('change', () => onSave(i.value));
    return i;
  };
  const check = (on, label, onToggle, attrs = {}) => {
    const w = el('label', 'inline-flex items-center gap-2'); const c = el('input'); c.type = 'checkbox'; c.checked = !!on;
    Object.entries(attrs).forEach(([k, v]) => c.setAttribute(k, v));
    c.addEventListener('change', () => onToggle(c.checked)); w.append(c, el('span', '', label)); return w;
  };
  const section = (key, title, rows, empty) => {
    const s = el('section', 'rounded-xl border border-white/10 p-3 space-y-2'); s.dataset.section = key;
    s.append(el('h3', 'font-bold', `${title}${rows.length ? ` (${rows.length})` : ''}`));
    if (!rows.length) s.append(el('p', 'text-secondary text-xs', empty || 'Nothing was found.'));
    rows.forEach((r) => s.append(r));
    return s;
  };
  const row = (...kids) => { const r = el('div', 'flex flex-wrap items-center gap-2 rounded-lg bg-white/5 p-2'); r.append(...kids.filter(Boolean)); return r; };
  const note = (t) => el('span', 'text-xs text-amber-300', t);

  function catalogRows(coll) {
    return list(profile[coll]).map((it) => {
      const r = row(
        check(it.approved, 'Use on my page', (on) => commit(on ? approveProfile(profile, [it.id]) : setApproved(profile, coll, it.id, false)), { 'data-approve': `${coll}.${it.id}` }),
        field(it.name, (v) => commit(editItem(profile, coll, it.id, { name: v })), { label: 'Name', attrs: { 'data-edit': 'name' } }),
        field(it.description, (v) => commit(editItem(profile, coll, it.id, { description: v })), { label: 'Description' }),
        field(it.price ?? '', (v) => commit(editItem(profile, coll, it.id, { price: v })), { label: 'Price' }),
        field(it.currency, (v) => commit(editItem(profile, coll, it.id, { currency: v })), { label: 'Currency' }),
        (it.buyUrl || it.bookingUrl || it.url) ? check(it.linkApproved, 'Show its link', (on) => commit(editItem(profile, coll, it.id, { linkApproved: on }))) : null,
        btn('Remove', () => commit(removeItem(profile, coll, it.id)), { 'data-remove': `${coll}.${it.id}` }),
      );
      return r;
    });
  }

  function offerRows() {
    return list(profile.offers).map((o) => row(
      check(o.approved, 'Use on my page', (on) => commit(on ? approveProfile(profile, [o.id]) : setApproved(profile, 'offers', o.id, false)), { 'data-approve': `offers.${o.id}` }),
      field(o.name, (v) => commit(editOffer(profile, o.id, { name: v }).profile), { label: 'Offer' }),
      field(o.discount, (v) => commit(editOffer(profile, o.id, { discount: v }).profile), { label: 'Discount' }),
      field(o.terms, (v) => commit(editOffer(profile, o.id, { terms: v }).profile), { label: 'Terms' }),
      btn('Remove', () => commit(removeItem(profile, 'offers', o.id)), { 'data-remove': `offers.${o.id}` }),
    ));
  }

  function pictureRows() {
    const counts = assetCategoryCounts(profile);
    const grid = el('div', 'grid grid-cols-2 sm:grid-cols-3 gap-2');
    list(profile.assets).filter((a) => !a.broken && (a.category !== 'logo')).forEach((a) => {
      const card = el('div', `rounded-lg border p-2 space-y-1 ${a.approved ? 'border-primary/60' : 'border-white/10'}`); card.dataset.asset = a.id;
      const img = el('img'); img.src = a.localUrl || a.url; img.alt = a.alt || a.name || 'Picture found on the website'; img.loading = 'lazy'; img.className = 'w-full h-24 object-cover rounded';
      img.addEventListener('error', () => commit(setAsset(profile, a.id, { broken: true, approved: false })));
      const sel = el('select', INPUT); sel.setAttribute('aria-label', 'Rights');
      RIGHTS.forEach((rt) => { const o = el('option', '', RIGHTS_LABEL[rt] || rt); o.value = rt; if (rt === (a.rights || 'unreviewed')) o.selected = true; sel.append(o); });
      sel.addEventListener('change', () => commit(setAsset(profile, a.id, { rights: sel.value, ...(sel.value === 'rejected' ? { rejected: true, approved: false } : { rejected: false }) })));
      const cat = el('select', INPUT); cat.setAttribute('aria-label', 'What it shows');
      ASSET_CATEGORIES.forEach((c) => { const o = el('option', '', c.replace(/_/g, ' ')); o.value = c; if (c === a.category) o.selected = true; cat.append(o); });
      cat.addEventListener('change', () => commit(setAsset(profile, a.id, { category: cat.value })));
      const actions = el('div', 'flex gap-1');
      actions.append(
        btn(a.approved ? 'Approved' : 'Approve', () => commit(a.approved ? setAsset(profile, a.id, { approved: false }) : approveProfile(profile, [a.id])), { 'data-approve': `assets.${a.id}` }),
        btn('Reject', () => commit(setAsset(profile, a.id, { rejected: true, approved: false, rights: 'rejected' })), { 'data-reject': `assets.${a.id}` }),
      );
      card.append(img, cat, sel, actions);
      if (a.approved && !['owned', 'licensed'].includes(a.rights)) card.append(note('Say you own it or have a licence for it to be used.'));
      grid.append(card);
    });
    const wrap = [];
    if (Object.keys(counts).length) wrap.push(el('p', 'text-xs text-secondary', Object.entries(counts).map(([k, n]) => `${k.replace(/_/g, ' ')}: ${n}`).join(' / ')));
    wrap.push(grid);
    return wrap;
  }

  function logoRows() {
    return list(profile.assets).filter((a) => a.category === 'logo' && !a.broken).map((a) => {
      const img = el('img', 'h-10 bg-white/10 rounded px-1'); img.src = a.localUrl || a.url; img.alt = a.alt || 'Logo found on the website'; img.loading = 'lazy';
      return row(img,
        btn(a.approved ? 'Approved' : 'Approve', () => commit(a.approved ? setAsset(profile, a.id, { approved: false }) : approveProfile(profile, [a.id])), { 'data-approve': `assets.${a.id}` }),
        btn('Reject', () => commit(setAsset(profile, a.id, { rejected: true, approved: false, rights: 'rejected' })), { 'data-reject': `assets.${a.id}` }));
    });
  }

  function videoRows() {
    return list(profile.videos).map((v) => {
      const sel = el('select', INPUT); sel.setAttribute('aria-label', 'Rights');
      RIGHTS.forEach((rt) => { const o = el('option', '', RIGHTS_LABEL[rt] || rt); o.value = rt; if (rt === (v.rights || 'unreviewed')) o.selected = true; sel.append(o); });
      sel.addEventListener('change', () => commit(setVideoRights(profile, v.id, sel.value)));
      return row(
        check(v.approved, 'Use on my page', (on) => commit(on ? approveProfile(profile, [v.id]) : setApproved(profile, 'videos', v.id, false)), { 'data-approve': `videos.${v.id}` }),
        field(v.title, (t) => commit(editVideo(profile, v.id, { title: t })), { label: 'Title' }), sel,
        btn('Remove', () => commit(removeItem(profile, 'videos', v.id)), { 'data-remove': `videos.${v.id}` }),
        v.approved && !['owned', 'licensed'].includes(v.rights) ? note('Needs "I own it" or "I have a licence" before it can be used.') : null);
    });
  }

  function contactRows() {
    return list(profile.contacts).map((c) => {
      const personal = needsOwnConfirmation(profile, c);
      return row(
        el('span', 'text-xs text-secondary', c.kind),
        field(c.value, (v) => { commit(editContact(profile, c.id, { value: v }).profile); }, { label: c.kind }),
        personal ? check(false, 'This is my business address', (on) => commit(confirmOwnAddress(profile, c.id, on))) : null,
        check(c.approved, 'Use on my page', (on) => commit(on ? approveProfile(profile, [c.id]) : setApproved(profile, 'contacts', c.id, false)), { 'data-approve': `contacts.${c.id}` }),
        btn('Remove', () => commit(removeItem(profile, 'contacts', c.id)), { 'data-remove': `contacts.${c.id}` }));
    });
  }

  function locationRows() {
    return list(profile.locations).map((l) => row(
      check(l.approved, 'Use on my page', (on) => commit(on ? approveProfile(profile, [l.id]) : setApproved(profile, 'locations', l.id, false)), { 'data-approve': `locations.${l.id}` }),
      el('span', '', [l.name, l.address].filter(Boolean).join(' - ') || 'Location'),
      btn('Remove', () => commit(removeItem(profile, 'locations', l.id)), { 'data-remove': `locations.${l.id}` })));
  }

  function testimonialRows() {
    return list(profile.testimonials).map((t) => row(
      el('q', 'italic', String(t.quote || t.text || '').slice(0, 200)), el('span', 'text-xs text-secondary', t.by || ''),
      check(t.permission === 'granted', 'The person agreed to be quoted', (on) => commit(setTestimonialPermission(profile, t.id, on)), { 'data-permission': t.id }),
      check(t.approved, 'Use on my page', (on) => commit(on ? approveProfile(profile, [t.id]) : setApproved(profile, 'testimonials', t.id, false)), { 'data-approve': `testimonials.${t.id}` }),
      btn('Remove', () => commit(removeItem(profile, 'testimonials', t.id)), { 'data-remove': `testimonials.${t.id}` })));
  }

  function faqRows() {
    return list(profile.faqs).map((f) => row(
      check(f.approved, 'Use on my page', (on) => commit(on ? approveProfile(profile, [f.id]) : setApproved(profile, 'faqs', f.id, false)), { 'data-approve': `faqs.${f.id}` }),
      field(f.q, (v) => commit(editFaq(profile, f.id, { q: v }).profile), { label: 'Question' }),
      field(f.a, (v) => commit(editFaq(profile, f.id, { a: v }).profile), { label: 'Answer' }),
      btn('Remove', () => commit(removeItem(profile, 'faqs', f.id)), { 'data-remove': `faqs.${f.id}` })));
  }

  function businessRows() {
    const b = profile.business || {};
    const ok = new Set(profile.approvedFields || []);
    // Phone and email are always offered (the owner can type them when the website had none); a value that is not a real phone or email is explained, never silently dropped.
    return ['name', 'tagline', 'description', 'industry', 'phone', 'email', 'address'].filter((k) => k in b || ['name', 'tagline', 'description', 'phone', 'email'].includes(k)).map((k) => row(
      el('span', 'w-24 text-xs text-secondary', k),
      (() => {
        const wrap = el('span', 'inline-flex flex-col gap-1');
        const err = el('span', 'text-xs text-amber-300'); err.setAttribute('role', 'alert'); err.dataset.fieldError = k;
        const input = field(b[k]?.value ?? '', (v) => {
          const check = validateBusinessField(k, v);
          if (!check.ok) { err.textContent = check.error || 'That value cannot be used.'; return; }
          err.textContent = '';
          commit(editBusinessField(profile, k, v));
        }, { label: k, attrs: { 'data-business-field': k } });
        wrap.append(input, err);
        return wrap;
      })(),
      check(ok.has(`business.${k}`), 'Use on my page', (on) => commit(on ? approveProfile(profile, [`business.${k}`]) : { ...profile, approvedFields: list(profile.approvedFields).filter((x) => x !== `business.${k}`) }), { 'data-approve': `business.${k}` })));
  }

  function brandRows() {
    const brand = profile.brand || {};
    const off = new Set(list(brand.rejectedColors).map((c) => String(c).toLowerCase()));
    const rows = list(brand.colors).map((c, ci) => {
      const sw = el('span', 'inline-block w-5 h-5 rounded border border-white/20'); sw.style.background = c;
      return row(sw, el('span', '', c), check(!off.has(String(c).toLowerCase()), 'Use this colour', (on) => commit({ ...profile, brand: { ...brand, rejectedColors: on ? [...off].filter((x) => x !== String(c).toLowerCase()) : [...off, String(c).toLowerCase()] } }), { 'data-colour': c }), ci === 0 ? createTip('brandColor') : null);
    });
    const fonts = list(brand.fonts);
    if (fonts.length) rows.push(row(el('span', '', `Fonts: ${fonts.join(', ')}`), check(list(profile.approvedExtras).includes('brand.fonts'), 'Use these fonts', (on) => commit(on ? approveProfile(profile, ['brand.fonts']) : { ...profile, approvedExtras: list(profile.approvedExtras).filter((x) => x !== 'brand.fonts') }), { 'data-approve': 'brand.fonts' }), createTip('brandFont')));
    return rows;
  }

  /** "Featured item" / "Featured video": which APPROVED product or service the hero promotes, and which approved video plays. Saved on the profile (`featured`). */
  function featuredRows() {
    const cand = featuredCandidates(profile); const cur = sanitizeFeatured(profile.featured) || {};
    const pick = (label, opts, value, attrs, onPick, tipId) => {
      const sel = el('select', INPUT); sel.setAttribute('aria-label', label); Object.entries(attrs).forEach(([k, v]) => sel.setAttribute(k, v));
      opts.forEach(([v, t]) => { const o = el('option', '', t); o.value = v; sel.append(o); });
      sel.value = opts.some(([v]) => v === value) ? value : opts[0][0];
      sel.addEventListener('change', () => onPick(sel.value));
      return row(el('span', 'font-semibold', label), sel, createTip(tipId));
    };
    const setF = (patch) => { const next = sanitizeFeatured({ ...cur, ...patch }); const rest = { ...profile }; delete rest.featured; commit(next ? { ...rest, featured: next } : rest); };
    const items = [['', 'Let the page decide'], ...cand.products.map((i) => [`products:${i.id}`, `Product: ${i.name}`]), ...cand.services.map((i) => [`services:${i.id}`, `Service: ${i.name}`])];
    const vids = [['', 'My own video (as it is)'], ...cand.videos.filter((v) => v.useUrl).map((v) => [v.id, v.name || v.id])];
    return [
      pick('Featured item', items, cur.id ? `${cur.kind}:${cur.id}` : '', { 'data-featured': 'item' }, (v) => { const [kind, ...id] = v.split(':'); setF(v ? { kind, id: id.join(':') } : { kind: '', id: '' }); }, 'featuredItem'),
      pick('Featured video', vids, cur.video || '', { 'data-featured': 'video' }, (v) => setF({ video: v }), 'featuredVideo'),
      el('p', 'text-xs text-secondary', 'Only approved items and videos are listed. The choice sets the first section headline, text, price, picture and main button; nothing is made up, and words you typed yourself are kept.'),
    ];
  }

  function draw() {
    const head = el('div', 'flex flex-wrap gap-2 items-center');
    head.append(btn('Approve all text (not pictures, videos or quotes)', () => commit(approveProfile(profile, [
      ...['products', 'services', 'offers', 'faqs', 'locations'].flatMap((c) => list(profile[c]).map((i) => i.id)),
      ...Object.keys(profile.business || {}).filter((k) => profile.business[k]?.value).map((k) => `business.${k}`),
    ])), { 'data-approve-all': '' }), createTip('useOnMyPage'));
    root.replaceChildren(head,
      section('business', 'About the business', businessRows()),
      section('services', 'Services', catalogRows('services')),
      section('products', 'Products', catalogRows('products')),
      section('offers', 'Offers', offerRows()),
      (() => { const rows = pictureRows(); const s = section('pictures', 'Pictures', []); s.querySelector('p')?.remove(); s.append(...rows); return s; })(),
      section('logos', 'Logos', logoRows()),
      section('videos', 'Videos', videoRows()),
      section('contacts', 'Contacts', contactRows()),
      section('locations', 'Locations', locationRows()),
      section('testimonials', 'Testimonials', testimonialRows()),
      section('faqs', 'Questions and answers', faqRows()),
      section('brand', 'Brand colours and fonts', brandRows()),
      (() => { const s = section('featured', 'Featured item and video', []); s.querySelector('p')?.remove(); s.append(...featuredRows()); return s; })());
  }
  draw();
  return { el: root, getProfile: () => profile, setProfile(next) { profile = next; draw(); } };
}
