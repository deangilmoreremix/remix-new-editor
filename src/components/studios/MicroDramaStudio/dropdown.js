// One shared dropdown, as in Zack D Studio.
import { positionModelSelectorDropdown } from '../../../lib/modelSelectorUI.js';
import { el, SECTION_LABEL } from './ui.js';

const CHECK = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#d9ff00" stroke-width="4"><polyline points="20 6 9 17 4 12"/></svg>';

export function createDropdown(container) {
  const node = el('div', 'fixed left-2 z-[200] transition-opacity opacity-0 pointer-events-none scale-95 glass rounded-3xl p-3 w-[calc(100vw-3rem)] max-w-xs shadow-4xl border border-white/10 flex flex-col');
  node.inert = true;
  let openKey = null;
  let outsideClick = null;
  const close = () => {
    node.inert = true;
    node.classList.add('opacity-0', 'pointer-events-none');
    node.classList.remove('opacity-100', 'pointer-events-auto');
    openKey = null;
    if (outsideClick) { window.removeEventListener('click', outsideClick); outsideClick = null; }
  };
  const open = (key, anchor, heading, items, selected, onPick) => {
    if (openKey === key) { close(); return; }
    close();
    openKey = key;
    const list = el('div', 'flex flex-col gap-1 max-h-[50vh] overflow-y-auto custom-scrollbar');
    for (const it of items) {
      const row = el('button', 'w-full text-left flex items-center justify-between p-3.5 hover:bg-white/5 rounded-2xl cursor-pointer transition-all group');
      row.type = 'button';
      row.setAttribute('aria-pressed', String(it.id === selected));
      const text = el('div', 'flex flex-col');
      text.appendChild(el('span', 'text-xs font-bold text-white opacity-80 group-hover:opacity-100', it.label));
      if (it.hint) text.appendChild(el('span', 'text-[10px] text-white/40 mt-0.5', it.hint));
      row.appendChild(text);
      if (it.id === selected) row.insertAdjacentHTML('beforeend', CHECK);
      row.onclick = (e) => { e.stopPropagation(); close(); onPick(it); };
      list.appendChild(row);
    }
    node.replaceChildren(el('div', `${SECTION_LABEL} px-3 py-2 border-b border-white/5 mb-2`, heading), list);
    node.inert = false;
    node.classList.remove('opacity-0', 'pointer-events-none');
    node.classList.add('opacity-100', 'pointer-events-auto');
    positionModelSelectorDropdown(node, anchor, 8, container);
    if (window.innerWidth < 768) { node.style.left = '50%'; node.style.transform = 'translateX(-50%)'; }
    outsideClick = () => close();
    setTimeout(() => window.addEventListener('click', outsideClick), 0);
  };
  return { node, open, close };
}
