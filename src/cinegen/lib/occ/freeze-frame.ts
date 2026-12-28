// [remix] One still picture of a video at a given second (for "Hold the last frame" in the Timeline Editor). Runs in the browser only.
export async function captureFrame(url: string, sec: number): Promise<{ blob: Blob; width: number; height: number }> {
  const v = document.createElement('video');
  v.muted = true; v.preload = 'auto'; v.crossOrigin = 'anonymous'; v.src = url;
  await new Promise<void>((ok, bad) => { v.onloadeddata = () => ok(); v.onerror = () => bad(new Error('The video could not be read to hold its last frame.')); });
  await new Promise<void>((ok, bad) => { v.onseeked = () => ok(); v.onerror = () => bad(new Error('The video could not seek to its last frame.')); v.currentTime = Math.max(0, Math.min(sec, (v.duration || sec) - 0.001)); });
  const c = document.createElement('canvas');
  c.width = v.videoWidth; c.height = v.videoHeight;
  c.getContext('2d')!.drawImage(v, 0, 0);
  const blob = await new Promise<Blob>((ok, bad) => c.toBlob((b) => (b ? ok(b) : bad(new Error('The frame could not be saved.'))), 'image/png'));
  v.removeAttribute('src'); v.load();
  return { blob, width: c.width, height: c.height };
}
