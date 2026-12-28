// src/lib/outreach/mediaDetails.js
//
// "Video details" for imported and recorded videos: duration, resolution, video codec, audio codec, frame rate, bitrate, file size,
// container and audio sample rate, read in the browser by MediaInfo (WebAssembly, lib/editor/metadataExtractor.js). Nothing is uploaded.

const fmtBytes = (n) => (n >= 1e9 ? `${(n / 1e9).toFixed(2)} GB` : n >= 1e6 ? `${(n / 1e6).toFixed(2)} MB` : n >= 1e3 ? `${(n / 1e3).toFixed(1)} KB` : `${n} B`);
const fmtRate = (bps) => (bps >= 1e6 ? `${(bps / 1e6).toFixed(2)} Mb/s` : `${Math.round(bps / 1e3)} kb/s`);
const fmtDuration = (s) => { const m = Math.floor(s / 60); return `${m}:${(s - m * 60).toFixed(2).padStart(5, '0')}`; };

/** Metadata (extractVideoMetadata / summarizeMediaInfo) -> [[label, value], ...] for display. Missing values show as "not available". */
export function detailRows(m = {}) {
  const na = 'not available';
  return [
    ['Duration', m.duration > 0 ? `${fmtDuration(m.duration)} (${m.duration.toFixed(2)} s)` : na],
    ['Resolution', m.width && m.height ? `${m.width} x ${m.height}` : na],
    ['Video codec', m.videoCodec || (m.hasVideo === false ? 'no picture' : na)],
    ['Audio codec', m.audioCodec || (m.hasAudio === false ? 'no sound' : na)],
    ['Frame rate', m.fps > 0 ? `${Math.round(m.fps * 1000) / 1000} fps` : na],
    ['Bitrate', m.bitrate > 0 ? `${fmtRate(m.bitrate)} overall${m.audioBitrate > 0 ? `, ${fmtRate(m.audioBitrate)} audio` : ''}` : na],
    ['File size', m.fileSize > 0 ? fmtBytes(m.fileSize) : na],
    ['Container', m.container || na],
    ['Audio sample rate', m.sampleRate > 0 ? `${m.sampleRate} Hz${m.channels ? `, ${m.channels === 1 ? 'mono' : m.channels === 2 ? 'stereo' : `${m.channels} channels`}` : ''}` : na],
  ];
}

/** Read the details of a video by URL (blob:, https:, or same-site). Rejects when it cannot be fetched (a 404/500 page is never handed to MediaInfo as if it were a video). */
export async function readMediaDetails(url, { fetchFn = globalThis.fetch?.bind(globalThis), extract } = {}) {
  const res = await fetchFn(url);
  if (!res || res.ok === false) throw new Error(`The video could not be read (${res?.status ? `HTTP ${res.status}` : 'no answer'}).`);
  const blob = await res.blob();
  const file = new File([blob], 'video', { type: blob.type });
  const run = extract || (await import('../editor/metadataExtractor.js')).extractVideoMetadata;
  return run(file);
}
