// src/components/outreach/AskDialog.js
//
// Our own yes/no question, in place of the browser's confirm() (requirements 13 and 49: the speech model download
// asks inside the studio, in the studio's look, with the size and where it comes from). It is a real dialog:
// role="dialog", aria-modal, keyboard focus kept inside (Tab cycles, Escape says no, focus goes back to what opened it).
// Resolves true for the confirm button and false for everything else (the other button, Escape, a click outside).
import { trapFocus } from '../../lib/outreach/focusTrap.js';

const el = (tag, cls = '', txt) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (txt !== undefined) n.textContent = txt;
  return n;
};

/**
 * @param {{ title:string, message:string, details?:string[], confirmLabel?:string, cancelLabel?:string, doc?:Document }} o
 * @returns {Promise<boolean>}
 */
export function askConfirm({ title, message, details = [], confirmLabel = 'Continue', cancelLabel = 'Not now', doc = globalThis.document } = {}) {
  if (!doc?.body) return Promise.resolve(false); // nowhere to ask: the safe answer is no
  return new Promise((resolve) => {
    const back = el('div', 'fixed inset-0 z-[10000] flex items-center justify-center bg-black/70 p-4');
    back.setAttribute('data-outreach-ask', '');
    const box = el('div', 'flex w-full max-w-md flex-col gap-3 rounded-2xl border border-white/15 bg-panel-bg p-5 text-white shadow-2xl');
    box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true');
    const titleId = `ask-title-${Math.random().toString(36).slice(2, 8)}`;
    const bodyId = `ask-body-${Math.random().toString(36).slice(2, 8)}`;
    box.setAttribute('aria-labelledby', titleId); box.setAttribute('aria-describedby', bodyId);
    const h = el('h2', 'text-lg font-extrabold', title); h.id = titleId;
    const p = el('p', 'text-sm leading-relaxed text-white/80', message); p.id = bodyId;
    box.append(h, p);
    if (details.length) {
      const ul = el('ul', 'flex flex-col gap-1 text-xs text-white/60');
      details.forEach((d) => ul.appendChild(el('li', '', d)));
      box.appendChild(ul);
    }
    const row = el('div', 'mt-1 flex flex-wrap justify-end gap-2');
    const no = el('button', 'rounded-full border border-white/20 px-4 py-2 text-sm font-bold text-white/80', cancelLabel); no.type = 'button'; no.setAttribute('data-ask-no', '');
    const yes = el('button', 'rounded-full bg-primary px-4 py-2 text-sm font-extrabold text-black', confirmLabel); yes.type = 'button'; yes.setAttribute('data-ask-yes', '');
    row.append(no, yes);
    box.appendChild(row);
    back.appendChild(box);
    doc.body.appendChild(back);
    let done = false;
    const release = trapFocus(box, { initial: yes, doc });
    const finish = (answer) => {
      if (done) return;
      done = true;
      doc.removeEventListener('keydown', onKey, true);
      release();
      back.remove();
      resolve(answer);
    };
    const onKey = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); finish(false); } };
    doc.addEventListener('keydown', onKey, true);
    yes.addEventListener('click', () => finish(true));
    no.addEventListener('click', () => finish(false));
    back.addEventListener('mousedown', (e) => { if (e.target === back) finish(false); });
  });
}
