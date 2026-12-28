// [remix] REN-019..030: what THIS browser can really encode, per resolution and codec. The Export tab shows the result and disables what is not
// possible with the reason; nothing is claimed that the encoder did not accept. The probes are injected so the decision logic is testable.
export type ExportPresetId = 'draft' | 'standard' | 'high';
export const PRESET_FRAME: Record<ExportPresetId, [number, number]> = { draft: [1280, 720], standard: [1920, 1080], high: [3840, 2160] };
export const FRAME_RATES = [24, 25, 30, 50, 60] as const;
export type FrameRate = (typeof FRAME_RATES)[number];

/** WebCodecs video encoder question: can `codec` encode `width`x`height` at `fps`. */
export type VideoConfigProbe = (codec: 'avc' | 'vp9', width: number, height: number, fps: number) => Promise<boolean>;

export interface ExportCapabilities {
  /** H.264 (MP4) encodable at this frame size and rate */
  h264: (w: number, h: number, fps?: number) => boolean;
  vp9: (w: number, h: number, fps?: number) => boolean;
  /** Per preset: which codec path can carry it, or why none can. */
  preset: Record<ExportPresetId, { ok: boolean; container: 'mp4' | 'webm' | null; reason?: string }>;
}

const key = (c: string, w: number, h: number, f: number) => `${c}:${w}x${h}@${f}`;

/** Which of the offered frame rates the encoder accepts at one frame size (H.264 or, failing that, VP9). One size at a time: probing every size at every rate is wasted work. */
export async function probeFrameRates(probe: VideoConfigProbe, w: number, h: number): Promise<Record<number, boolean>> {
  const out: Record<number, boolean> = {};
  for (const f of FRAME_RATES) out[f] = (await probe('avc', w, h, f).catch(() => false)) || (await probe('vp9', w, h, f).catch(() => false));
  return out;
}

/** Probe the three presets at 30 fps (one at a time). */
export async function probeExportCapabilities(probe: VideoConfigProbe): Promise<ExportCapabilities> {
  const seen = new Map<string, boolean>();
  for (const [w, h] of Object.values(PRESET_FRAME)) for (const c of ['avc', 'vp9'] as const) seen.set(key(c, w, h, 30), await probe(c, w, h, 30).catch(() => false));
  const h264 = (w: number, h: number, f = 30) => seen.get(key('avc', w, h, f)) ?? false;
  const vp9 = (w: number, h: number, f = 30) => seen.get(key('vp9', w, h, f)) ?? false;
  const preset = {} as ExportCapabilities['preset'];
  for (const id of ['draft', 'standard', 'high'] as const) {
    const [w, h] = PRESET_FRAME[id];
    const label = id === 'high' ? '4K' : id === 'standard' ? '1080p' : '720p';
    if (h264(w, h, 30)) preset[id] = { ok: true, container: 'mp4' };
    else if (vp9(w, h, 30)) preset[id] = { ok: true, container: 'webm', reason: `This browser has no H.264 encoder for ${label} (${w}x${h}); it will write WebM (VP9 + Opus) instead.` };
    else preset[id] = { ok: false, container: null, reason: `This browser's video encoder does not accept ${label} (${w}x${h}), so it is not offered.` };
  }
  return { h264, vp9, preset };
}

/** The real browser probe (WebCodecs). */
export const browserVideoProbe: VideoConfigProbe = async (codec, width, height, fps) => {
  if (typeof VideoEncoder !== 'function') return false;
  const cfg = { codec: codec === 'avc' ? 'avc1.640034' : 'vp09.00.50.08', width, height, bitrate: 8_000_000, framerate: fps };
  return !!(await VideoEncoder.isConfigSupported(cfg)).supported;
};

/** A custom frame: both sides 16..7680 and even (the encoders need even sides). Returns the corrected size and a note when it was changed. */
export function normalizeCustomSize(w: number, h: number): { width: number; height: number; note?: string } | { error: string } {
  if (!Number.isFinite(w) || !Number.isFinite(h)) return { error: 'Enter a width and a height in pixels.' };
  if (w < 16 || h < 16) return { error: 'The smallest frame is 16 x 16 pixels.' };
  if (w > 7680 || h > 7680) return { error: 'The largest side is 7680 pixels.' };
  const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);
  const width = even(w), height = even(h);
  return { width, height, ...(width !== Math.round(w) || height !== Math.round(h) ? { note: `Sizes are rounded to even numbers: ${width} x ${height}.` } : {}) };
}
