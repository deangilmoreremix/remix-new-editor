// "Edit video" in the Library: opens a finished video in one of the editors.
// The editor picks the video up once, when it opens, with takeEditVideo(id).
import { openInWorkbench } from './workbench.js';

const KEY = 'sv_edit_video';
const TTL = 10 * 60 * 1000;

export const EDIT_GROUPS = [
  { title: 'Cut and arrange', editors: [
    { id: 'timeline', label: 'Timeline' },
    { id: 'workbench', label: 'Workbench' },
    { id: 'smartchat', label: 'SmartChat' },
  ] },
  { title: 'Change with AI', editors: [
    { id: 'video', label: 'Video Studio' },
    { id: 'lipsync', label: 'Lip Sync' },
    { id: 'videotools', label: 'Video Tools' },
  ] },
];

export function openVideoInEditor(editor, item, navigate) {
  const video = { url: item.url, name: String(item.prompt || item.name || 'My video').slice(0, 80) };
  if (editor === 'workbench') return openInWorkbench({ ...item, type: 'video' }, { navigate });
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ ...video, editor, at: Date.now() }));
  } catch { /* storage blocked: the editor still opens, empty */ }
  navigate(editor);
  return true;
}

/** The video waiting for this editor, or null. Reading it clears it. */
export function takeEditVideo(editor) {
  try {
    const pending = JSON.parse(sessionStorage.getItem(KEY) || 'null');
    if (!pending || pending.editor !== editor) return null;
    sessionStorage.removeItem(KEY);
    return Date.now() - pending.at > TTL ? null : pending;
  } catch {
    return null;
  }
}

/** Hands the video file to an editor running in an iframe (SmartChat) until it answers. */
export function sendVideoToFrame(iframe, video, { every = 1000, tries = 60 } = {}) {
  const id = `${video.at || Date.now()}`;
  let timer = 0;
  let stopped = false;
  const stop = () => {
    stopped = true;
    clearInterval(timer);
    window.removeEventListener('message', onReply);
  };
  function onReply(event) {
    if (event.source === iframe.contentWindow && event.data?.type === 'smartvideo.media.imported' && event.data.id === id) stop();
  }
  window.addEventListener('message', onReply);
  const done = (async () => {
    const response = await fetch(video.url);
    if (!response.ok) throw new Error(`Could not read the video (${response.status})`);
    const blob = await response.blob();
    const ext = blob.type.includes('webm') ? 'webm' : 'mp4';
    const file = new File([blob], `${video.name}.${ext}`, { type: blob.type || 'video/mp4' });
    if (stopped) return;
    let left = tries;
    timer = setInterval(() => {
      if (left-- <= 0) { stop(); return; }
      if (iframe.src) iframe.contentWindow?.postMessage({ type: 'smartvideo.media.import', id, file }, new URL(iframe.src, window.location.href).origin);
    }, every);
  })();
  return { stop, done };
}
