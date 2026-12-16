// SmartVid Animation Agent — port of the prompt-to-motion-graphics template
// (apps/motion-agent, built to public/motion-agent/ by `npm run build:motion-agent`).
// Describe an animation, the agent writes Remotion code, the Player previews it live,
// follow-up chat edits it, and "Render & Download" renders the MP4 in the browser
// (@remotion/web-renderer). The finished video is uploaded and saved to the library.
//
// postMessage (same origin; see apps/motion-agent/src/host/bridge.ts):
//   → sv:auth      Clerk session token + the user's own OpenAI key (BYOK)
//   ← sv:ready
//   ← sv:exported  { blob, name, prompt }
import { mountStudioChrome } from '../../../lib/studioChrome.js';
import { createEditorBanner } from '../../../lib/thumbnails.js';
import { apiKeyManager } from '../../../lib/apiKeyManager.js';
import { saveGeneration } from '../../../lib/generationHistory.js';
import { uploadFileToSupabase } from '../../../lib/uploadService.js';
import { createLandingPageButton, openLandingPageFor } from '../../studio/landingPageAction.js';
import { createRetargetButton, retargetFor } from '../../studio/retargetAction.js';
import { consumeStudioPrefill } from '../../../lib/studioPrefill.js';
import { createStudioVideoPagesButton } from '../../studio/studioVideoPagesButton.js';

// Explicit index.html: the dev server's SPA fallback would otherwise serve the main app.
export const MOTION_AGENT_APP_PATH = '/motion-agent/index.html';
// BYOK: the user's own OpenAI key (API key modal) is re-sent on this timer and when the
// window regains focus, so a key added or changed in Settings reaches the editor quickly.
const TOKEN_REFRESH_MS = 15_000;

function getUserOpenAIKey() {
  try { return apiKeyManager.getOpenAIKey() || null; } catch { return null; }
}

async function getClerkToken() {
  try {
    const session = window.Clerk?.session;
    return session && typeof session.getToken === 'function' ? (await session.getToken()) || null : null;
  } catch {
    return null;
  }
}

export function VideoAgentStudio() {
  const container = document.createElement('div');
  // studio-short-scroll / studio-short-host (src/style.css): on a short screen the studio scrolls as a whole and the embedded app keeps a usable height.
  container.className = 'studio-short-scroll w-full flex flex-col overflow-hidden bg-app-bg';
  // The app shell grows to the sidebar's height; pin the agent to the viewport instead.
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

  const { topbar } = mountStudioChrome(container, { currentRoute: 'video-agent', title: 'Animation Agent' });
  // The banner carries the page title, so the bar below it only holds status.
  topbar.querySelector('.studio-topbar__title')?.remove();
  container.insertBefore(createEditorBanner('video-agent', 'Animation Agent', 'Describe an animation and the agent writes, previews and renders it'), container.firstChild);
  const status = document.createElement('span');
  status.className = 'text-xs text-secondary mr-3';
  status.setAttribute('aria-live', 'polite');
  topbar.appendChild(status);
  topbar.appendChild(createStudioVideoPagesButton({ studioId: 'video-agent', getAsset: () => ({ type: 'video' }) }));

  const body = document.createElement('div');
  body.className = 'relative flex-1 min-h-0 studio-short-host';
  container.appendChild(body);

  const iframe = document.createElement('iframe');
  // A brief staged by another studio (e.g. a Brand Kit's "Make with Animation Agent") opens the agent's generate page.
  const stagedBrief = consumeStudioPrefill('video-agent');
  iframe.src = stagedBrief?.prompt
    ? `${MOTION_AGENT_APP_PATH}#/generate?${new URLSearchParams({ prompt: stagedBrief.prompt })}`
    : MOTION_AGENT_APP_PATH;
  iframe.title = 'Animation Agent';
  iframe.className = 'absolute inset-0 w-full h-full border-0 bg-black';
  iframe.setAttribute('allow', 'clipboard-read; clipboard-write; fullscreen');
  body.appendChild(iframe);

  let tokenTimer = null;
  const sendToken = async () => {
    iframe.contentWindow?.postMessage({ type: 'sv:auth', token: await getClerkToken(), openaiKey: getUserOpenAIKey() }, window.location.origin);
  };

  // After the video is saved: a text button in the same style as the status line.
  let landingBtn = null;
  let retargetBtn = null;
  const showLandingButton = (url) => {
    landingBtn?.remove();
    retargetBtn?.remove();
    landingBtn = createLandingPageButton({ className: 'text-xs font-bold text-primary hover:underline mr-3' });
    landingBtn.onclick = () => { void openLandingPageFor({ url, type: 'video', studio: 'videoagent' }); };
    retargetBtn = createRetargetButton({ className: 'text-xs font-bold text-primary hover:underline mr-3' });
    retargetBtn.onclick = () => { void retargetFor({ url, type: 'video', studio: 'videoagent' }); };
    status.after(landingBtn);
    landingBtn.after(retargetBtn);
  };

  async function saveExport(blob, name, prompt) {
    status.textContent = 'Saving video to your library…';
    try {
      const file = new File([blob], name || 'video-agent.mp4', { type: 'video/mp4' });
      const { url } = await uploadFileToSupabase(file, { category: 'video' });
      saveGeneration({ studio: 'videoagent', type: 'video', url, prompt: prompt || 'Animation Agent animation' });
      status.textContent = 'Saved to your library';
      showLandingButton(url);
    } catch (e) {
      status.textContent = `Downloaded — couldn't save to library (${e?.message || 'upload failed'})`;
    }
  }

  const onMessage = (e) => {
    if (e.origin !== window.location.origin || e.source !== iframe.contentWindow) return;
    const d = e.data;
    if (!d || typeof d.type !== 'string') return;
    if (d.type === 'sv:ready') {
      sendToken();
      clearInterval(tokenTimer);
      tokenTimer = setInterval(sendToken, TOKEN_REFRESH_MS);
      window.addEventListener('focus', sendToken);
    } else if (d.type === 'sv:exported' && d.blob instanceof Blob) {
      saveExport(d.blob, typeof d.name === 'string' ? d.name : 'video-agent.mp4', typeof d.prompt === 'string' ? d.prompt : '');
    }
  };
  window.addEventListener('message', onMessage);

  container.cleanup = () => {
    clearInterval(tokenTimer);
    window.removeEventListener('message', onMessage);
    window.removeEventListener('focus', sendToken);
    window.removeEventListener('resize', fit);
    window.removeEventListener('sv:chrome-changed', fit);
  };
  return container;
}

export default VideoAgentStudio;
