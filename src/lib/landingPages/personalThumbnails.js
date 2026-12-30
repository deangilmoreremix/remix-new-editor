// Personal thumbnails for the Personal links / Prepare a campaign flow. Reuses, without changing, the existing personalised thumbnail styles
// and their canvas drawing (the Video Outreach / Thumbnail designer bridge) and the editor's own upload. Nothing is drawn from a business that is
// not this prospect: the business name from their contact row, their approved logo, a frame of their own video file, or a picture the owner uploaded.
// The finished picture is the prospect's thumbnail (shown before their video plays); the page's sharing card stays generic on purpose.
import { fixPersonName, fixBusinessName } from '../nameCase.js';

const BRIDGE = '../../features/personalization/components/social-publishing/thumbnail/designer/personalized';
export const THUMB_W = 1280;
export const THUMB_H = 720;

export const isFileVideo = (u) => /\.(mp4|webm|mov|m4v)(\?|#|$)/i.test(String(u || ''));
/** YouTube, Vimeo and Wistia show the provider's own picture; a frame can only be taken from a video file. */
export const frameNote = (video) => (!video ? 'this prospect has no video yet' : isFileVideo(video) ? '' : 'a frame can only be taken from a video file (YouTube, Vimeo and Wistia show their own picture); upload a picture instead');

const loadImage = (src, cors = true) => new Promise((resolve, reject) => {
  const img = new Image();
  if (cors) img.crossOrigin = 'anonymous';
  img.onload = () => resolve(img);
  img.onerror = () => reject(new Error('That picture could not be read.'));
  img.src = src;
});

/** All 30 existing styles, as { id, name, category, needsQr }. The QR style is drawn with the prospect's personal link (or the page's public link). */
export async function loadThumbnailStyles() {
  const b = await import(/* @vite-ignore */ `${BRIDGE}/outreachBridge.ts`);
  return b.outreachTemplates({ qr: true }).map((t) => ({ id: t.id, name: `${t.number}. ${t.name}`, category: t.category, needsQr: b.templateNeedsQr(t.id) }));
}

/**
 * Draw one prospect's thumbnail onto `canvas`. `source` is 'frame' (a frame of their video file) or 'picture' (the owner's uploaded picture).
 * @returns {Promise<string[]>} what could not be used (said to the owner, never faked)
 */
export async function drawProspectThumbnail(canvas, { styleId, fields = {}, company = '', logo = '', accent = '', video = '', source = 'frame', picture = '', qrLink = '' }) {
  const b = await import(/* @vite-ignore */ `${BRIDGE}/outreachBridge.ts`);
  const { ensureTemplateFonts } = await import(/* @vite-ignore */ `${BRIDGE}/templateFonts.ts`);
  await ensureTemplateFonts();
  const issues = [];
  let logoImg = null;
  if (logo) { try { logoImg = await loadImage(logo); } catch { issues.push('their logo could not be read here, so it is left out'); } }
  let frame = null;
  if (source === 'picture') {
    if (picture) { try { frame = await loadImage(picture); } catch { issues.push('your picture could not be read'); } } else issues.push('no picture uploaded yet');
  } else if (video && isFileVideo(video)) {
    try {
      const { openFrameSource } = await import(/* @vite-ignore */ `${BRIDGE}/videoFrames.ts`);
      const src = await openFrameSource(video);
      try { frame = await loadImage(await src.capture(Math.min(1, src.duration / 2), THUMB_W), false); } finally { src.dispose(); }
    } catch (e) { issues.push(e instanceof Error ? e.message : 'a frame of their video could not be read'); }
  } else issues.push(frameNote(video));
  let qr = null;
  if (b.templateNeedsQr(styleId)) {
    try { const { makeQrDataUrl } = await import(/* @vite-ignore */ `${BRIDGE}/qr.ts`); const data = await makeQrDataUrl(qrLink); qr = data ? await loadImage(data, false) : null; } catch { qr = null; }
    if (!qr) issues.push('the QR code could not be made from a secure link');
  }
  canvas.width = THUMB_W; canvas.height = THUMB_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Drawing is not supported in this browser.');
  b.drawOutreachTemplate(ctx, { templateId: styleId, contact: { firstName: fixPersonName(fields.firstname || ''), lastName: fixPersonName(fields.lastname || ''), company: fixBusinessName(fields.company || company || ''), website: '' }, frame, logo: logoImg, qr, width: THUMB_W, height: THUMB_H, showPlay: true, brandColor: accent || '' });
  return issues;
}

export const canvasPng = (canvas) => new Promise((resolve) => { try { canvas.toBlob((x) => resolve(x), 'image/png'); } catch { resolve(null); } });

/** Store a picture through the editor's existing upload; '' unless it comes back as an https address. */
export async function uploadPicture(file) {
  const { uploadMedia } = await import('./mediaUpload.js');
  const r = await uploadMedia(file);
  const url = r && typeof r === 'object' ? r.url : r;
  return typeof url === 'string' && /^https:\/\//i.test(url) ? url : '';
}
