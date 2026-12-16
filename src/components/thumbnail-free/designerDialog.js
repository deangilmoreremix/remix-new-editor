// src/components/thumbnail-free/designerDialog.js
//
// ONE way for any studio to open the app's existing free Thumbnail Designer: a full-screen dialog that mounts the same
// designer (30 layouts, personalization, video frames, GIF) and hands back a saved picture. Used by the Video Pages
// (Puck) editor and any studio that wants a cover / poster. It does not make a second designer, call an AI model or
// start a server: the picture is drawn in the browser and saved with the app's own media upload.
//
//   const r = await openThumbnailDesigner({ source: 'video-pages', videoUrl, headline, personalization, initialProject });
//   r === null                      -> closed without a picture
//   r = { url, type, width, height, project, gif? }   -> url is the saved https address; keep `project` to edit it again
import { trapFocus } from '../../lib/outreach/focusTrap.js';
import { lockScroll, unlockScroll } from '../../lib/landingPages/scrollLock.js';
import { uploadMedia } from '../../lib/landingPages/mediaUpload.js';

/** Pure: the context a studio may pass, cleaned (https links only, short text). */
export function cleanContext(ctx = {}) {
  const https = (u) => (/^https:\/\/[^\s]+$/i.test(String(u || '')) ? String(u) : '');
  const text = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
  return {
    source: text(ctx.source, 40) || 'studio',
    videoUrl: https(ctx.videoUrl),
    backgroundImageUrl: https(ctx.backgroundImageUrl),
    headline: text(ctx.headline, 80),
    aspectRatio: /^\d{1,2}:\d{1,2}$/.test(String(ctx.aspectRatio || '')) ? ctx.aspectRatio : '16:9',
    personalization: ctx.personalization && typeof ctx.personalization === 'object' ? ctx.personalization : undefined,
    initialProject: ctx.initialProject && typeof ctx.initialProject === 'object' ? ctx.initialProject : null,
  };
}

let openNow = null;

/** @returns {Promise<null | {url:string, type:string, width:number, height:number, project:object}>} */
export function openThumbnailDesigner(ctx = {}, deps = {}) {
  if (openNow) return openNow;            // one designer at a time
  const c = cleanContext(ctx);
  const doc = deps.document || document;
  const upload = deps.upload || uploadMedia;
  const mount = deps.mount || (async (host, o) => (await import('../modals/thumbnail-free/mountFreeThumbnailDesigner.jsx')).mountFreeThumbnailDesigner(host, o));

  openNow = new Promise((resolve) => {
    const overlay = doc.createElement('div');
    overlay.setAttribute('data-thumbnail-designer-dialog', '');
    overlay.setAttribute('data-lp-skip', '');
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', 'Thumbnail designer');
    overlay.style.cssText = 'position:fixed;inset:0;z-index:2147483000;background:rgba(0,0,0,.72);display:flex;align-items:flex-start;justify-content:center;overflow:auto;padding:16px;';
    const panel = doc.createElement('div');
    panel.style.cssText = 'width:min(1180px,100%);background:#0b0b0f;color:#fff;border:1px solid rgba(255,255,255,.1);border-radius:14px;padding:12px;';
    const bar = doc.createElement('div');
    bar.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px;';
    const title = doc.createElement('strong');
    title.textContent = 'Design a thumbnail';
    title.style.cssText = 'font-size:14px;';
    const close = doc.createElement('button');
    close.type = 'button'; close.textContent = 'Close'; close.setAttribute('data-designer-close', '');
    close.style.cssText = 'padding:6px 12px;border-radius:8px;border:1px solid rgba(255,255,255,.2);background:transparent;color:#fff;cursor:pointer;';
    const status = doc.createElement('p');
    status.setAttribute('role', 'status'); status.setAttribute('data-designer-status', '');
    status.style.cssText = 'margin:0 0 8px;font-size:12px;color:#fcd34d;min-height:0;';
    const host = doc.createElement('div');
    host.setAttribute('data-designer-host', '');
    bar.append(title, close); panel.append(bar, status, host); overlay.append(panel);
    doc.body.append(overlay);
    lockScroll();
    const release = trapFocus(overlay, { initial: close });
    let mounted = null;
    let finished = false;
    const finish = (value) => {
      if (finished) return; finished = true;
      doc.removeEventListener('keydown', onKey, true);
      try { mounted?.unmount(); } catch { /* already gone */ }
      release(); unlockScroll(); overlay.remove(); openNow = null;
      resolve(value);
    };
    const onKey = (e) => { if (e.key === 'Escape' && !e.defaultPrevented) { e.stopPropagation(); finish(null); } };
    doc.addEventListener('keydown', onKey, true);
    close.addEventListener('click', () => finish(null));

    mount(host, {
      aspectRatio: c.aspectRatio, videoUrl: c.videoUrl || undefined, headline: c.headline,
      backgroundImageUrl: c.backgroundImageUrl || undefined, initialProject: c.initialProject, personalization: c.personalization,
      onCancel: () => finish(null),
      onDone: async (result) => {
        status.textContent = 'Saving your thumbnail…';
        try {
          const saved = await upload(result.file);
          const url = typeof saved === 'string' ? saved : saved?.url;
          if (typeof url !== 'string' || !/^https:\/\//i.test(url)) throw new Error('The picture could not be saved to your account. Sign in and try again.');
          finish({ url, type: result.type, width: result.width, height: result.height, project: result.project });
        } catch (e) {
          status.textContent = e?.message || 'The picture could not be saved. Try again.';
        }
      },
    }).then((m) => { if (finished) { try { m?.unmount(); } catch { /* */ } } else mounted = m; })
      .catch((e) => { status.textContent = `The designer could not open (${e?.message || 'load failed'}).`; });
  });
  return openNow;
}
