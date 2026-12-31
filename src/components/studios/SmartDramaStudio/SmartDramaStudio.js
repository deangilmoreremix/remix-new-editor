// SmartDrama: idea or script -> short drama. The studio is the customized AID Studio (OpenHiggsBolt apps/smartdrama),
// built by go.smartvid.app and proxied to /smartdrama-app here (netlify.toml), so the frame is this app's own origin and
// signs in with the same Clerk session. It talks to the shared Beam backend directly.
import { createEditorBanner } from '../../../lib/thumbnails.js';

const APP = '/smartdrama-app/';

export function SmartDramaStudio() {
  const container = document.createElement('div');
  Object.assign(container.style, { width: '100%', display: 'flex', flexDirection: 'column', overflow: 'hidden' });
  // Pin to the viewport below the header (the app shell grows with the sidebar).
  const fit = () => {
    const header = document.querySelector('#app > header, header');
    const top = header ? Math.round(header.getBoundingClientRect().height) : 56;
    container.style.height = `calc(100dvh - ${top}px)`;
    container.style.position = 'sticky';
    container.style.top = `${top}px`;
  };
  fit();
  requestAnimationFrame(fit);
  window.addEventListener('resize', fit);
  window.addEventListener('sv:chrome-changed', fit); // full-screen studio mode hides or restores the top bar

  const frame = document.createElement('iframe');
  frame.src = APP;
  frame.title = 'SmartDrama';
  frame.setAttribute('allow', 'clipboard-read; clipboard-write; fullscreen; microphone; camera; autoplay');
  Object.assign(frame.style, { flex: '1 1 0%', minHeight: '0', width: '100%', border: '0', background: '#050505' });
  container.append(createEditorBanner('microdrama', 'SmartDrama', 'Turn one story idea into a short drama'), frame);

  container.cleanup = () => {
    window.removeEventListener('resize', fit);
    window.removeEventListener('sv:chrome-changed', fit);
  };
  return container;
}

export default SmartDramaStudio;
