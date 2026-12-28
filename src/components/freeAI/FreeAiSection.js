// src/components/freeAI/FreeAiSection.js
//
// A collapsed "Free AI (on this device)" section for a studio's sidebar. The React panel loads only when the
// section is first opened, and its model is released when the section is cleaned up.
const LIME = '#d9ff00';

/** @param {HTMLElement} parent  @param {{ initialText?: string, accent?: string }} [o] */
export function createFreeAiSection(parent, { initialText = '', accent = LIME } = {}) {
  const box = document.createElement('details');
  box.setAttribute('data-free-ai-section', '');
  box.style.cssText = 'border-top: 1px solid rgba(255,255,255,0.06); margin-top: 4px; padding: 8px 0;';
  const sum = document.createElement('summary');
  sum.style.cssText = 'cursor: pointer; font-size: 12px; font-weight: 700;';
  sum.textContent = 'Free AI (on this device)';
  const host = document.createElement('div');
  host.style.cssText = 'margin-top: 8px;';
  box.append(sum, host);
  let unmount = null;
  box.addEventListener('toggle', async () => {
    if (box.open && !unmount) {
      const { mountFreeAi } = await import('./mountPanels.js');
      unmount = mountFreeAi(host, { accent, initialText });
    }
  });
  parent.appendChild(box);
  return { element: box, cleanup: () => { try { unmount?.(); } catch { /* already gone */ } unmount = null; box.remove(); } };
}
