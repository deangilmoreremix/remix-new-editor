// [smartvideo] "Edit video" in the SmartVideo Library hands a finished video to this editor.
// The embedding page posts { type: 'smartvideo.media.import', id, file } until it gets 'smartvideo.media.imported' back.
// The file then goes through the same import as the upload button.
import { useEffect, useRef } from 'react';
import { emptyProjectDoc, navigateTo } from '../app/appShell';
import { createProject } from '../persist/projectStore';

let pending: File | null = null;
let seen = '';
let listener: ((file: File) => void) | null = null;

export function listenForSmartvideoMedia(): void {
  window.addEventListener('message', (event: MessageEvent) => {
    const data = event.data as { type?: string; id?: string; file?: unknown } | null;
    // Only the page that frames this editor may hand it a file.
    if (window.parent === window || event.source !== window.parent) return;
    if (data?.type !== 'smartvideo.media.import' || !(data.file instanceof File) || !data.id) return;
    (event.source as Window).postMessage({ type: 'smartvideo.media.imported', id: data.id }, '*');
    if (data.id === seen) return;
    seen = data.id;
    if (listener) { listener(data.file); return; }
    pending = data.file;
    // No project is open yet: make one, so the editor has somewhere to put the video.
    if (!/^#\/editor\//.test(window.location.hash)) {
      void createProject(data.file.name, emptyProjectDoc()).then((project) => navigateTo(`#/editor/${project.id}`));
    }
  });
}

/** The open editor imports whatever was handed over, now or later. */
export function useSmartvideoMedia(importFile: (file: File) => unknown): void {
  const latest = useRef(importFile);
  latest.current = importFile;
  useEffect(() => {
    listener = (file) => { void latest.current(file); };
    if (pending) { const file = pending; pending = null; listener(file); }
    return () => { listener = null; };
  }, []);
}
