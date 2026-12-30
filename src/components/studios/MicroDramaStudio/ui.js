// Small DOM helpers and the studio's shared classes.
export const el = (tag, cls = '', text = '') => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text) n.textContent = text;
  return n;
};
// Hover help (read by the shared tooltip layer).
export const tip = (node, name, text) => { node.dataset.helpName = name; node.dataset.helpText = text; return node; };

export const CARD = 'relative group rounded-lg overflow-hidden border border-white/10 bg-[#0a0a0a] shadow-xl hover:border-primary/50 transition-all duration-300 flex flex-col';
export const PANEL = 'rounded-lg border border-white/10 bg-[#0a0a0a] p-3 flex flex-col gap-2 min-w-0';
export const GRID = 'w-full grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6';
export const SECTION_LABEL = 'text-[10px] font-bold text-secondary uppercase tracking-widest';
export const CONTROL_BTN = 'flex items-center gap-1.5 md:gap-2.5 px-3 md:px-4 py-2 md:py-2.5 bg-white/5 hover:bg-white/10 rounded-xl md:rounded-2xl transition-all border border-white/5 group whitespace-nowrap disabled:opacity-50';
export const PRIMARY_BTN = 'btn-primary-modern px-[14px] py-2 min-h-[40px] text-[13px] font-bold rounded-2xl inline-flex items-center justify-center gap-1.5 hover:scale-105 active:scale-95 transition-all w-full sm:w-auto shadow-lg disabled:opacity-50';
export const FIELD = 'w-full bg-white/5 border border-white/10 rounded-xl px-3 py-2 text-sm text-white placeholder:text-muted focus:outline-none focus:border-primary/45';

export const button = (label, cls, name, help, onClick) => {
  const b = el('button', cls, label);
  b.type = 'button';
  if (onClick) b.onclick = onClick;
  return tip(b, name, help);
};
