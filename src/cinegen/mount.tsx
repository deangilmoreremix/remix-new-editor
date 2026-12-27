// [remix] Page entry for the router: returns a DOM element hosting the CineGen workspace (React 19 island).
import { createRoot } from 'react-dom/client';
import './styles/globals.css';
import './styles/edit-tab.css';
import './styles/director-tab.css';
import './styles/theme-remix.css';
import { installElectronShim } from './adapters/electron-shim';
import { registerWebApi } from './adapters/web-api';
import { registerWebStore } from './adapters/web-store';
import { importLegacyProjects } from './adapters/legacy-import';
import { ErrorBoundary } from '@cinegen/components/error-boundary';
import { WebApp } from './WebApp';
import { hydratePlugins } from '@cinegen/lib/occ/plugins';
import { createEditorBanner } from '../lib/thumbnails.js';
import { assetToRow } from '@cinegen/lib/db-converters';
import { takeEditVideo } from '../lib/editHandoff.js';

// "Edit video" from the Library: make a project that already holds the video, and open it.
async function openEditVideo(): Promise<void> {
  const video = takeEditVideo('timeline') as { url: string; name: string } | null;
  if (!video) return;
  try {
    const db = window.electronAPI.db;
    const { project } = await db.createProject(video.name) as { project: { id: string } };
    await db.insertAsset(assetToRow({ id: crypto.randomUUID(), name: video.name, type: 'video', url: video.url, sourceUrl: video.url, createdAt: new Date().toISOString() }, project.id));
    const url = new URL(window.location.href);
    url.searchParams.set('project', project.id);
    url.searchParams.set('storage', 'db');
    window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
  } catch (error) {
    console.warn('[edit-video] could not open it in the timeline:', error);
  }
}

export function CineGenEditorPage(): HTMLElement {
  installElectronShim();
  registerWebStore();
  void hydratePlugins(); // [remix] OpenChatCut plugin packs installed earlier register their fx / LUTs / transitions / zoom presets
  registerWebApi(); // real implementations must be in place before the workspace subscribes to media events
  const el = document.createElement('div');
  el.id = 'cinegen-editor-page';
  // [remix] host frame: the workspace fills the app's content area, so the app header and left menu stay visible and usable.
  el.className = 'cinegen-root';
  Object.assign(el.style, { position: 'absolute', inset: '0', zIndex: '0', minHeight: '0', overflowX: 'hidden', overflowY: 'auto', contain: 'layout', background: 'var(--bg-void)', color: 'var(--text-primary)', fontFamily: 'var(--font-display)', display: 'flex', flexDirection: 'column' });
  // Same studio banner as every other page; the editor renders in the host below it.
  const banner = createEditorBanner('timeline', 'Timeline Editor', 'Edit, caption, personalise and export your video');
  // CineGen's unlayered `* { padding: 0 }` reset beats Tailwind's layered px-*/pt-* utilities, so set the banner's padding inline.
  banner.style.padding = '24px 24px 0';
  const bannerText = banner.querySelector('h1')?.parentElement as HTMLElement | null;
  if (bannerText) bannerText.style.paddingLeft = '28px';
  el.appendChild(banner);
  const host = document.createElement('div');
  // [remix] the editor never gets squeezed below 640px by the banner: when the window is short the page scrolls instead of clipping the workspace.
  // No `contain` here: layout containment would make the modals' `position: fixed` relative to this host (below the banner), so the banner would paint over their top.
  // The outer frame is already the containing block, so modals cover the whole editor area, banner included.
  // zIndex 20: above the banner's own z-10 text layer, so modals paint over it.
  Object.assign(host.style, { flex: '1 0 640px', minHeight: '0', position: 'relative', zIndex: '20', overflow: 'hidden', display: 'flex', flexDirection: 'column' });
  el.appendChild(host);
  const root = createRoot(host);
  // Bring over projects saved by the earlier build (once), then show the project manager.
  void importLegacyProjects().then(openEditVideo).finally(() => root.render(<ErrorBoundary><WebApp /></ErrorBoundary>));
  (el as HTMLElement & { cleanup?: () => void }).cleanup = () => { setTimeout(() => root.unmount(), 0); };
  return el;
}
