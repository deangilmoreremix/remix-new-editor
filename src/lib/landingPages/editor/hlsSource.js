/**
 * HLS (.m3u8) playback for the published player. Safari and iOS play HLS natively, so those get the plain `src`. Everywhere else
 * hls.js (Apache-2.0) is loaded on demand, only when the page really has an HLS video, and it picks the quality by itself.
 * Not HLS, or no support at all: nothing changes and the player keeps its normal behaviour.
 */
export const isHlsUrl = (url) => /\.m3u8(?:[?#]|$)/i.test(String(url || ''));

/**
 * @param {HTMLVideoElement} video
 * @param {string} url https HLS playlist
 * @param {{ load?: () => Promise<any>, onError?: (message: string) => void }} [opts]
 * @returns {Promise<{ mode: 'native' | 'hls' | 'unsupported', destroy: () => void }>}
 */
export async function attachHls(video, url, { load = () => import('hls.js'), onError = () => {} } = {}) {
  const none = { mode: 'unsupported', destroy() {} };
  if (!video || !isHlsUrl(url) || !/^https:/i.test(url)) return none;
  if (video.canPlayType?.('application/vnd.apple.mpegurl')) { video.src = url; return { mode: 'native', destroy() { video.removeAttribute('src'); } }; }
  let Hls;
  try { Hls = (await load()).default; } catch { onError('This video could not be loaded.'); return none; }
  if (!Hls?.isSupported?.()) { onError('This browser cannot play this video format.'); return none; }
  const hls = new Hls({ enableWorker: true, lowLatencyMode: false });
  let retries = 0; let recoveries = 0;
  hls.on(Hls.Events.ERROR, (_e, data) => {
    if (!data?.fatal) return;
    // One retry of a failed load and one media recovery; after that the visitor is told instead of the player retrying forever.
    const noPlaylist = /^manifest/i.test(String(data.details || ''));   // the playlist itself failed: restarting the load cannot help
    if (data.type === Hls.ErrorTypes.NETWORK_ERROR && !noPlaylist && retries++ < 1) { try { hls.startLoad(); } catch { /* gone */ } return; }
    if (data.type === Hls.ErrorTypes.MEDIA_ERROR && recoveries++ < 1) { try { hls.recoverMediaError(); } catch { /* gone */ } return; }
    onError('This video could not be played.'); hls.destroy();
  });
  hls.loadSource(url);
  hls.attachMedia(video);
  return { mode: 'hls', destroy() { try { hls.destroy(); } catch { /* already destroyed */ } } };
}
