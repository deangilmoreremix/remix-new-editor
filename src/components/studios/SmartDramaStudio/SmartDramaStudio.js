// SmartDrama: idea or script -> short drama. The studio is the customized AID Studio (OpenHiggsBolt apps/smartdrama),
// built by go.smartvid.app and proxied to /smartdrama-app here (netlify.toml), so the frame is this app's own origin and
// signs in with the same Clerk session. It talks to the shared Beam backend directly.
import { createEditorBanner } from '../../../lib/thumbnails.js';

const APP = '/smartdrama-app/';

export function SmartDramaStudio() {
  const container = document.createElement('div');
  // On a short screen the page scrolls and the studio keeps a usable height, as in the other framed studios (src/style.css).
  container.className = 'studio-short-scroll';
  Object.assign(container.style, { width: '100%', display: 'flex', flexDirection: 'column' });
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
  Object.assign(frame.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', border: '0', background: '#050505' });
  const body = document.createElement('div');
  body.className = 'studio-short-host';
  Object.assign(body.style, { position: 'relative', flex: '1 1 0%', minHeight: '0' });
  body.appendChild(frame);
  container.append(createEditorBanner('microdrama', 'SmartDrama', 'Turn one story idea into a short drama'), body);

  // The frame has no key screen of its own: it asks for this app's API keys window.
  const onMessage = (event) => {
    if (event.origin !== window.location.origin || event.source !== frame.contentWindow) return;
    if (event.data?.type === 'smartvid:open-api-keys') {
      window.dispatchEvent(new CustomEvent('navigate', { detail: { page: 'settings' } }));
    }
  };
  window.addEventListener('message', onMessage);

  container.cleanup = () => {
    window.removeEventListener('message', onMessage);
    window.removeEventListener('resize', fit);
    window.removeEventListener('sv:chrome-changed', fit);
  };
  return container;
}

export default SmartDramaStudio;
