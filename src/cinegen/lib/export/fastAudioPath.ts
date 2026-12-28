// [remix] REN-009 / REN-010 / REN-011 / REN-018: Path A. When the picture of the timeline is the original video, untouched, only the sound changed
// (new narration, music, levels), the export keeps the original encoded video stream and writes a new audio track next to it: the renderer mixes the
// timeline sound (audio-only render, the same mix the full export uses), then Mediabunny copies the video packets and encodes AAC. No picture re-encode.
// When anything about the picture changed, `fastAudioEligibility` says why and the caller uses the full render. Nothing is silently re-encoded.
import { exportDubbedVideo } from '../../../features/personalization/shared/personalization/localAI/dubbing/exportDub';
import { localMediaBlob } from '../../../lib/editor/remotion/localMedia.js';

export interface FastClip {
  id?: string; inputPath: string; startTime: number; duration: number; trimStart: number; speed: number; type: string; trackKind?: string; opacity?: number; flipH?: boolean; flipV?: boolean;
  fadeIn?: number; fadeOut?: number; kf?: unknown[]; transform?: unknown; fx?: unknown[]; lut?: unknown; zoom?: unknown; captions?: unknown; anim?: unknown; pitch?: unknown; blendMode?: string; compoundGroup?: string;
}
const EPS = 0.05;

export type Eligibility = { ok: true; video: FastClip } | { ok: false; reason: string };

/** Pure decision: is the picture exactly the original file, from its first frame to its last? */
export function fastAudioEligibility(clips: FastClip[], o: { overlays?: number; transitions?: number } = {}): Eligibility {
  const pictures = clips.filter((c) => (c.type === 'video' || c.type === 'image' || c.type === 'group') && c.trackKind !== 'audio');
  if (pictures.length === 0) return { ok: false, reason: 'There is no video picture to keep.' };
  if (pictures.length > 1) return { ok: false, reason: 'The picture is made of more than one clip.' };
  const v = pictures[0];
  if (v.type !== 'video') return { ok: false, reason: 'The picture is not a video file.' };
  const why: string[] = [];
  if (v.startTime > EPS) why.push('the video does not start at 0:00');
  if (v.trimStart > EPS) why.push('the start of the video is trimmed');
  if (Math.abs((v.speed || 1) - 1) > 1e-6) why.push('the video speed was changed');
  if ((v.opacity ?? 1) !== 1) why.push('the video opacity was changed');
  if (v.flipH || v.flipV) why.push('the video is flipped');
  if ((v.fadeIn ?? 0) > 0 || (v.fadeOut ?? 0) > 0) why.push('the video fades in or out');
  if (v.kf?.length) why.push('the video has keyframes');
  if (v.transform) why.push('the video is moved, scaled or cropped');
  if (v.fx?.length || v.lut || v.anim || v.zoom || (v.blendMode && v.blendMode !== 'normal')) why.push('effects, a look, zoom or animation are on the video');
  if (v.captions) why.push('captions are drawn on the video');
  if ((o.overlays ?? 0) > 0) why.push('text, images or animations are drawn over the video');
  if ((o.transitions ?? 0) > 0) why.push('the timeline has transitions');
  const end = v.startTime + v.duration;
  for (const c of clips) {
    if (c === v) continue;
    if (c.type === 'image' || c.type === 'group' || (c.type === 'video' && c.trackKind !== 'audio')) { why.push('there are other pictures on the timeline'); break; }
    if (c.startTime + c.duration > end + EPS) { why.push('the sound runs past the end of the video'); break; }
  }
  return why.length ? { ok: false, reason: `The picture changed: ${why.join('; ')}.` } : { ok: true, video: v };
}

export type FastResult =
  | { ok: true; blob: Blob; extension: 'mp4' | 'webm'; videoCodec: string; audioCodec: string; ms: number }
  | { ok: false; reason: string; cancelled?: boolean };

type ExportModel = (model: unknown, o: { container: string; signal?: AbortSignal; onProgress?: (p: number) => void }) => Promise<Blob>;

export async function runFastAudioExport(o: { clips: FastClip[]; model: { width: number; height: number }; exportModel: ExportModel; signal?: AbortSignal; onProgress?: (p: number) => void; overlays?: number; transitions?: number }): Promise<FastResult> {
  const t0 = performance.now();
  const el = fastAudioEligibility(o.clips, o);
  if (!el.ok) return { ok: false, reason: el.reason };
  try {
    const path = el.video.inputPath;
    const source = localMediaBlob(path) ?? (await (await fetch(path)).blob());
    // the source file must be what the full render would draw: same frame shape and the whole file
    const mb = await import('mediabunny');
    const input = new mb.Input({ formats: mb.ALL_FORMATS, source: new mb.BlobSource(source) });
    const track = await input.getPrimaryVideoTrack();
    if (!track) return { ok: false, reason: 'The file has no video picture.' };
    const srcRatio = track.displayWidth / track.displayHeight, outRatio = o.model.width / o.model.height;
    if (Math.abs(srcRatio - outRatio) > 0.02) return { ok: false, reason: `The picture shape (${track.displayWidth}x${track.displayHeight}) differs from the export frame (${o.model.width}x${o.model.height}), so the full render has to reframe it.` };
    const dur = await input.computeDuration();
    if (Math.abs(dur - el.video.duration) > 0.15) return { ok: false, reason: `Only part of the video is used (${el.video.duration.toFixed(2)} s of ${dur.toFixed(2)} s).` };
    if (o.signal?.aborted) return { ok: false, reason: 'Cancelled.', cancelled: true };
    // 1. the mix: the renderer's own audio-only export of this timeline (volume, fades, EQ, mute/solo, master volume apply)
    const wav = await o.exportModel(o.model, { container: 'wav', signal: o.signal, onProgress: (p) => o.onProgress?.(p * 0.6) });
    const Ctx = (globalThis as { OfflineAudioContext?: typeof OfflineAudioContext }).OfflineAudioContext!;
    const decoded = await new Ctx(2, 48000, 48000).decodeAudioData(await wav.arrayBuffer());
    const channels = Array.from({ length: Math.min(2, decoded.numberOfChannels) }, (_, c) => new Float32Array(decoded.getChannelData(c)));
    // 2. the picture is copied, the sound is encoded and both are muxed
    const out = await exportDubbedVideo(source, channels, decoded.sampleRate, { signal: o.signal, onProgress: (p) => o.onProgress?.(0.6 + p * 0.4) });
    if (!out.ok) return { ok: false, reason: out.message, cancelled: out.reason === 'cancelled' };
    return { ok: true, blob: out.blob, extension: out.extension, videoCodec: out.videoCodec, audioCodec: out.audioCodec, ms: Math.round(performance.now() - t0) };
  } catch (e) {
    if (o.signal?.aborted) return { ok: false, reason: 'Cancelled.', cancelled: true };
    return { ok: false, reason: (e as Error)?.message || 'The fast path failed.' };
  }
}
