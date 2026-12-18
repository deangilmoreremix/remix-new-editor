/**
 * Video technical report from MediaInfo (mediainfo.js, WebAssembly, runs in the browser; the file never leaves the device).
 * `buildVideoReport` is pure: it reads the `format: 'object'` JSON MediaInfo returns. `analyzeVideoFile` runs MediaInfo
 * on a File. Facts come straight from MediaInfo; the `checks` apply fixed, documented thresholds for web and email use.
 */

export interface VideoStream { codec?: string; profile?: string; width?: number; height?: number; fps?: number; fpsMode?: string; bitrate?: number; bitDepth?: number; chroma?: string; colorSpace?: string; rotation?: number; scanType?: string }
export interface AudioStream { codec?: string; channels?: number; sampleRate?: number; bitrate?: number; language?: string }
export interface VideoReport {
  container?: string
  durationSeconds?: number
  fileBytes?: number
  overallBitrate?: number
  streamable?: boolean
  video: VideoStream[]
  audio: AudioStream[]
  hasSubtitles: boolean
  checks: { code: string; severity: 'ok' | 'info' | 'warn'; message: string }[]
}

const num = (v: unknown): number | undefined => { const n = typeof v === 'number' ? v : parseFloat(String(v ?? '')); return Number.isFinite(n) ? n : undefined }
const str = (v: unknown): string | undefined => (v == null || v === '' ? undefined : String(v))

export const EMAIL_VIDEO_MAX_BYTES = 10 * 1024 * 1024
export const WEB_MAX_BITRATE = 8_000_000

/** `info` is the object MediaInfo returns with `format: 'object'` (`{ media: { track: [...] } }`). */
export function buildVideoReport(info: any, fileBytes?: number): VideoReport {
  const tracks: any[] = info?.media?.track ?? []
  const general = tracks.find((t) => t['@type'] === 'General') ?? {}
  const video: VideoStream[] = tracks.filter((t) => t['@type'] === 'Video').map((t) => ({
    codec: str(t.Format), profile: str(t.Format_Profile), width: num(t.Width), height: num(t.Height), fps: num(t.FrameRate), fpsMode: str(t.FrameRate_Mode),
    bitrate: num(t.BitRate), bitDepth: num(t.BitDepth), chroma: str(t.ChromaSubsampling), colorSpace: str(t.ColorSpace), rotation: num(t.Rotation), scanType: str(t.ScanType),
  }))
  const audio: AudioStream[] = tracks.filter((t) => t['@type'] === 'Audio').map((t) => ({ codec: str(t.Format), channels: num(t.Channels), sampleRate: num(t.SamplingRate), bitrate: num(t.BitRate), language: str(t.Language) }))
  const dur = num(general.Duration)
  const r: VideoReport = {
    container: str(general.Format), durationSeconds: dur, fileBytes: fileBytes ?? num(general.FileSize), overallBitrate: num(general.OverallBitRate),
    streamable: general.IsStreamable == null ? undefined : String(general.IsStreamable).toLowerCase() === 'yes',
    video, audio, hasSubtitles: tracks.some((t) => t['@type'] === 'Text'), checks: [],
  }
  const add = (code: string, severity: 'ok' | 'info' | 'warn', message: string) => r.checks.push({ code, severity, message })
  const v = video[0]
  if (!v) { add('no-video', 'warn', 'No video stream found.'); return r }
  const h264 = /^AVC/i.test(v.codec ?? '')
  if (h264) add('codec', 'ok', 'H.264 video plays in every mainstream browser and email client that supports video.')
  else if (/HEVC|H\.?265/i.test(v.codec ?? '')) add('codec', 'warn', 'HEVC (H.265) does not play in several browsers; re-export as H.264 for the web.')
  else if (/AV1|VP9|VP8/i.test(v.codec ?? '')) add('codec', 'info', `${v.codec} plays in modern browsers but not in all email clients or older devices.`)
  else add('codec', 'info', `Video codec: ${v.codec ?? 'unknown'}.`)
  if (v.fpsMode && /VFR/i.test(v.fpsMode)) add('vfr', 'warn', 'Variable frame rate: can drift out of sync in some editors and players. Convert to constant frame rate.')
  if ((v.bitDepth ?? 8) > 8) add('bitdepth', 'warn', `${v.bitDepth}-bit video is not supported by many browsers; use 8-bit.`)
  if (v.chroma && v.chroma !== '4:2:0') add('chroma', 'warn', `Chroma subsampling ${v.chroma}: browsers expect 4:2:0.`)
  if (v.rotation && v.rotation % 360 !== 0) add('rotation', 'info', `Rotation flag ${v.rotation} degrees: players apply it, some tools ignore it.`)
  if (v.scanType && /interlaced/i.test(v.scanType)) add('interlaced', 'warn', 'Interlaced video; deinterlace before publishing.')
  const br = v.bitrate ?? r.overallBitrate
  if (br && br > WEB_MAX_BITRATE) add('bitrate', 'warn', `Bitrate ${(br / 1e6).toFixed(1)} Mbps is high for web delivery (guideline: under ${WEB_MAX_BITRATE / 1e6} Mbps for 1080p).`)
  if (!audio.length) add('audio', 'info', 'No audio track.')
  else if (!/AAC/i.test(audio[0]!.codec ?? '')) add('audio', 'info', `Audio is ${audio[0]!.codec ?? 'unknown'}; AAC is the safest choice for MP4.`)
  if (r.streamable === false && /MPEG-4/i.test(r.container ?? '')) add('faststart', 'warn', 'MP4 metadata is at the end of the file, so playback waits for a full download. Re-export with "fast start".')
  if (r.fileBytes && r.fileBytes > EMAIL_VIDEO_MAX_BYTES) add('size', 'info', `${(r.fileBytes / 1048576).toFixed(1)} MB is above a typical email attachment budget (${EMAIL_VIDEO_MAX_BYTES / 1048576} MB); link to it or send a GIF.`)
  if (v.width && v.height && v.height > v.width) add('orientation', 'info', 'Vertical video: best for stories and shorts, small in an email.')
  if (!r.checks.some((c) => c.severity === 'warn')) add('summary', 'ok', 'No compatibility problems found.')
  return r
}

/**
 * Runs MediaInfo on a File. The host supplies the loader (`() => import('mediainfo.js')`) so this module compiles in apps
 * that do not have the package; `locateFile` can point at the wasm file when the bundler does not resolve it by default.
 */
export async function analyzeVideoFile(file: Blob, opts: { load?: () => Promise<any>; locateFile?: (path: string, prefix: string) => string } = {}): Promise<VideoReport> {
  if (!opts.load) throw new Error('MediaInfo is not available in this app')
  const mod: any = await opts.load()
  const factory = mod.default ?? mod.mediaInfoFactory ?? mod.MediaInfo ?? mod
  const mi = await factory({ format: 'object', ...(opts.locateFile ? { locateFile: opts.locateFile } : {}) })
  try {
    const info = await mi.analyzeData(file.size, async (size: number, offset: number) => new Uint8Array(await file.slice(offset, offset + size).arrayBuffer()))
    return buildVideoReport(info, file.size)
  } finally {
    try { mi.close() } catch { /* best effort */ }
  }
}
