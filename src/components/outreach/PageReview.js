// src/components/outreach/PageReview.js
//
// "Draft pages: review and share" (VO-10 slice C). One row per prospect: their thumbnail, the approved facts on their page, their personal link and where the page stands. A person
// ticks the pages they have looked at, presses Publish once (after a confirm that says exactly how many links go live and how many stay off), and only the ticked pages are offered
// for sharing: copy a link, copy all links, a QR code (PNG), the email text (subject and body with the link) and a CSV. The studio never sends, mails or opens anything itself.
import { linkPlan, publishConfirmText, pageReviewRows, shareRows, reviewSummary, shareCsv, copyAllText, emailDraftFor, allEmailsText, previewLinkFor } from '../../lib/outreach/pageShare.js';
import { qrPngBlob, downloadBlob } from '../../lib/outreach/qrPack.js';
import { safeFileName } from '../../lib/outreach/zipStore.js';

const el = (tag, cls = '', txt) => { const n = document.createElement(tag); if (cls) n.className = cls; if (txt !== undefined) n.textContent = txt; return n; };
const btn = (label, onClick, attr = '') => {
  const b = el('button', 'rounded-full border border-white/[0.08] bg-transparent px-3 py-1.5 text-xs font-bold text-white/70 transition-colors hover:border-white/[0.18] hover:bg-white/[0.06] hover:text-white disabled:cursor-not-allowed disabled:opacity-40', label);
  b.type = 'button'; if (attr) b.setAttribute(attr, ''); b.addEventListener('click', onClick); return b;
};
const ROWS = 50;

async function copy(text, b, copyText) {
  const was = b.textContent;
  try { await copyText(text); b.textContent = 'Copied'; } catch { b.textContent = 'Copy failed'; }
  setTimeout(() => { b.textContent = was; }, 1600);
}

/**
 * @param {{ draft:object, box?:HTMLElement, available:boolean, unavailableReason?:string, publishAvailable:boolean, publishReason?:string, message?:{ok:boolean,text:string}|null, busy?:boolean, progress?:string,
 *   approve:(ids:string[], on:boolean)=>void, makeDrafts:()=>void, makeOne?:(id:string)=>void, publish:()=>void, downloadText:(name:string,text:string)=>void,
 *   copyText?:(t:string)=>Promise<void>, confirm?:(t:string)=>boolean, showAll?:boolean, setShowAll?:()=>void, qr?:(link:string)=>Promise<Blob|null>, save?:(blob:Blob,name:string)=>void, masterId?:string }} o
 */
export function renderPageReviewCard(o) {
  const copyText = o.copyText || ((t) => navigator.clipboard.writeText(t));
  const card = o.box || el('section', 'flex flex-col gap-4 rounded-3xl border border-white/10 bg-panel-bg p-6 shadow-[0_24px_60px_-28px_rgba(0,0,0,0.9)]');
  card.setAttribute('data-outreach-page-review', '');
  if (!o.box) card.append(el('h3', 'text-lg font-semibold text-white', 'Draft pages: review and share'), el('p', 'rounded-2xl bg-white/[0.04] px-4 py-2.5 text-sm text-white/60 -mt-2', 'Each prospect gets their own page, made from the facts you approved and their own thumbnail.'));
  card.appendChild(el('p', 'text-xs text-white/55', 'A page stays a draft until you tick it and press Publish: its personal link is switched off until then (it shows the page without their details). Only the links of ticked pages go live; every other link stays switched off. Nothing is sent from here: you copy the links, QR codes or email text and send them yourself.'));
  const rows = pageReviewRows(o.draft);
  if (!rows.length) { card.appendChild(el('p', 'text-sm text-white/55', 'Add prospects first.')); return card; }
  const sum = reviewSummary(rows);
  const head = el('div', 'flex flex-wrap items-center gap-2 text-xs text-white/70');
  const line = el('span', 'mr-2', `${sum.withPage} of ${sum.total} have a draft page, ${sum.withThumbnail} have a thumbnail, ${sum.approved} approved${sum.needsUpdate ? `, ${sum.needsUpdate} need an update` : ''}.`);
  line.setAttribute('data-page-review-summary', '');
  const make = btn('Make draft pages for everyone', () => o.makeDrafts(), 'data-page-review-make'); make.disabled = !o.available || !!o.busy;
  make.title = o.available ? 'Makes a draft page for each prospect with approved facts. Nothing is published or sent.' : (o.unavailableReason || 'Not available here');
  head.append(line, make);
  if (o.progress) head.appendChild(el('span', 'text-white/60', o.progress));
  if (!o.available && o.unavailableReason) head.appendChild(el('span', 'text-amber-200', o.unavailableReason));
  card.appendChild(head);

  const ready = rows.filter((r) => r.pageUrl && !r.needsUpdate);
  const bar = el('div', 'flex flex-wrap items-center gap-2');
  const all = btn('Approve every page that is up to date', () => o.approve(ready.map((r) => r.id), true), 'data-page-review-approve-all'); all.disabled = !ready.length || ready.every((r) => r.approved) || !!o.busy;
  const none = btn('Clear approvals', () => o.approve(rows.filter((r) => r.approved).map((r) => r.id), false), 'data-page-review-clear'); none.disabled = !sum.approved || !!o.busy;
  const pub = btn(`Publish (${sum.approved})`, () => {
    if (!sum.approved) return;
    const note = publishConfirmText(linkPlan(o.draft, o.masterId || ''));
    if ((o.confirm || ((t) => window.confirm(t)))(note)) o.publish();
  }, 'data-page-review-publish');
  pub.disabled = !sum.approved || !o.publishAvailable || !!o.busy;
  pub.title = o.publishAvailable ? 'Switches the other links off and the ticked ones on. You confirm first.' : (o.publishReason || 'Publishing is not available here');
  bar.append(all, none, pub);
  if (!o.publishAvailable && o.publishReason) bar.appendChild(el('span', 'text-[11px] text-amber-200', o.publishReason));
  card.appendChild(bar);
  if (o.message) { const m = el('p', `text-xs ${o.message.ok ? 'text-emerald-200' : 'text-red-300'}`, o.message.text); m.setAttribute('data-page-review-message', ''); m.setAttribute('role', 'status'); card.appendChild(m); }

  const list = el('div', 'flex max-h-[28rem] flex-col divide-y divide-white/5 overflow-y-auto');
  rows.slice(0, o.showAll ? rows.length : ROWS).forEach((r) => {
    const row = el('div', 'flex flex-wrap items-start gap-3 py-2.5 text-xs'); row.setAttribute('data-page-review-row', r.id);
    const tick = el('input'); tick.type = 'checkbox'; tick.checked = r.approved; tick.disabled = !r.pageUrl || r.needsUpdate || !!o.busy; tick.setAttribute('data-page-review-approve', r.id);
    tick.setAttribute('aria-label', `Approve the page for ${r.name}`); tick.title = r.needsUpdate ? 'Update this page first (use Update personal page), then look at it again' : 'I looked at this page';
    tick.addEventListener('change', () => o.approve([r.id], tick.checked));
    const who = el('div', 'w-40 shrink-0'); who.append(el('div', 'truncate font-semibold text-white/90', r.name), el('div', 'truncate text-white/45', r.company));
    const thumb = el('div', 'w-28 shrink-0'); thumb.setAttribute('data-page-review-thumb', r.id);
    if (r.thumbnailPresent) {
      const img = el('img', 'h-14 w-24 rounded-lg border border-white/10 object-cover'); img.src = r.thumbnailUrl; img.alt = `Thumbnail for ${r.name}`; img.loading = 'lazy'; img.referrerPolicy = 'no-referrer';
      thumb.append(img, el('div', r.thumbnailOnPage ? 'text-emerald-200' : 'text-amber-200', r.pageUrl ? (r.thumbnailOnPage ? 'On their page' : 'Not on their page yet') : 'Made'));
    } else thumb.appendChild(el('div', 'text-white/45', 'No thumbnail'));
    const facts = el('div', 'min-w-0 flex-1'); facts.setAttribute('data-page-review-facts', r.id);
    if (r.reviewed) {
      facts.appendChild(el('div', 'text-white/80', r.facts.length ? `Uses: ${r.facts.join(', ')}` : 'Uses no approved facts'));
      if (r.omitted.length) facts.appendChild(el('div', 'text-white/45', `Left out: ${r.omitted.map((x) => `${x.what} (${x.why})`).join('; ')}`));
    } else facts.appendChild(el('div', 'text-white/45', r.pageUrl ? 'Made before this list existed: use Update personal page to see what it uses.' : 'No page yet: approve the prospect\u2019s facts in Research, then make the draft page.'));
    const where = el('div', 'w-48 shrink-0'); where.setAttribute('data-page-review-link', r.id);
    where.appendChild(el('div', r.approved ? 'font-semibold text-emerald-200' : r.needsUpdate ? 'font-semibold text-amber-200' : 'font-semibold text-white/70', r.status));
    if (r.pageUrl) {
      const a = el('a', 'block truncate text-primary underline', r.pageUrl); a.href = previewLinkFor(r).href; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.title = previewLinkFor(r).note; a.setAttribute('data-page-review-open', r.id);
      where.appendChild(a);
    }
    if (o.makeOne) {
      const one = btn(r.pageUrl ? 'Update personal page' : 'Make personal page', () => o.makeOne(r.id), 'data-page-review-update'); one.disabled = !o.available || !!o.busy;
      one.title = r.pageUrl ? 'Makes this page again with the facts and thumbnail it has now. Its link is switched off until you tick it again, unless nothing you looked at changed.' : 'Makes a draft page for this prospect. Nothing is published.';
      where.appendChild(one);
    }
    row.append(tick, who, thumb, facts, where);
    list.appendChild(row);
  });
  card.appendChild(list);
  if (rows.length > ROWS && !o.showAll && o.setShowAll) { const more = el('button', 'self-start text-xs font-bold text-primary', `Show all ${rows.length}`); more.type = 'button'; more.addEventListener('click', o.setShowAll); card.appendChild(more); }

  // Sharing: only approved pages. Everything here is text or a picture the person copies or downloads.
  const share = shareRows(o.draft);
  const box = el('div', 'flex flex-col gap-2 rounded-xl border border-white/10 p-3'); box.setAttribute('data-page-review-share', String(share.length));
  box.appendChild(el('h4', 'text-xs font-bold uppercase tracking-wide text-white/60', 'Share the approved pages'));
  box.appendChild(el('p', 'text-xs text-white/55', share.length ? `${share.length} approved page${share.length === 1 ? '' : 's'} can be shared. "Preview what they see" does not count as a visit while you are signed in; a link opened signed out does. Publishing again keeps every link you already shared working.` : 'Approve at least one page to share it. Pages you have not approved are never offered here.'));
  const top = el('div', 'flex flex-wrap gap-2');
  const csv = btn('Download links (CSV)', () => o.downloadText(`personal-pages-${new Date().toISOString().slice(0, 10)}.csv`, shareCsv(share)), 'data-page-review-csv'); csv.disabled = !share.length;
  const all2 = btn('Copy all links', (e) => copy(copyAllText(share), e.currentTarget, copyText), 'data-page-review-copy-all'); all2.disabled = !share.length;
  const mails = btn('Copy all email texts', (e) => copy(allEmailsText(o.draft, share), e.currentTarget, copyText), 'data-page-review-copy-emails'); mails.disabled = !share.length;
  top.append(csv, all2, mails); box.appendChild(top);
  const per = el('div', 'flex max-h-64 flex-col divide-y divide-white/5 overflow-y-auto');
  share.slice(0, o.showAll ? share.length : ROWS).forEach((r) => {
    const line2 = el('div', 'flex flex-wrap items-center gap-2 py-1.5 text-xs'); line2.setAttribute('data-page-share-row', r.id);
    line2.appendChild(el('span', 'w-40 shrink-0 truncate font-semibold text-white/90', r.name));
    line2.append(
      btn('Copy link', (e) => copy(r.pageUrl, e.currentTarget, copyText), 'data-page-share-copy'),
      btn('Copy email', (e) => { const m = emailDraftFor(o.draft, r); return copy(`Subject: ${m.subject}\n\n${m.text}`, e.currentTarget, copyText); }, 'data-page-share-email'),
      btn('QR (PNG)', async () => { const blob = await (o.qr || ((l) => qrPngBlob(l)))(r.pageUrl); if (blob) (o.save || downloadBlob)(blob, `${safeFileName(r.name, 'prospect')}-qr.png`); }, 'data-page-share-qr'),
    );
    const open = el('a', 'text-primary underline', 'Preview what they see'); open.href = previewLinkFor(r).href; open.target = '_blank'; open.rel = 'noopener noreferrer'; open.title = previewLinkFor(r).note; open.setAttribute('data-page-share-preview', r.id);
    line2.appendChild(open);
    per.appendChild(line2);
  });
  box.appendChild(per);
  card.appendChild(box);
  return card;
}
