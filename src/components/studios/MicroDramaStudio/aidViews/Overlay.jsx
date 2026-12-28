'use client';

// Full-screen box for editors and previews, in place of aid-studio's modals.
import React, { useEffect } from 'react';
import { Button, Media } from '../parts.jsx';

export default function Overlay({ label, onClose, children }) {
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div role="dialog" aria-modal="true" aria-label={label} className="fixed inset-0 z-[200] bg-black/80 flex items-center justify-center p-4" onClick={onClose}>
      <div className="w-full max-w-2xl max-h-full overflow-y-auto rounded-xl border border-white/10 bg-[#0a0a0a] p-4 flex flex-col gap-3" onClick={(e) => e.stopPropagation()}>
        <h2 className="text-sm font-bold text-white">{label}</h2>
        {children}
        <Button help="Closes this box. Text is saved when you leave a field." onClick={onClose}>Done</Button>
      </div>
    </div>
  );
}

export function Preview({ items, onClose }) {
  return (
    <Overlay label="Preview" onClose={onClose}>
      {items.map((item) => <Media key={item.url} url={item.url} kind={item.kind || 'image'} label={item.name} />)}
    </Overlay>
  );
}

export function download(url, name) {
  const a = document.createElement('a');
  Object.assign(a, { href: url, download: name, target: '_blank', rel: 'noreferrer' });
  a.click();
}
