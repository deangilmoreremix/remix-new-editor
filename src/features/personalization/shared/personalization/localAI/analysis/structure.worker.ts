/// <reference lib="webworker" />
/**
 * Reads a video's structure off the main thread: metadata, sampled frames, shot boundaries, scene pictures and the audio level
 * envelope. Uses mediabunny (WebCodecs) so nothing here touches the DOM. Replies: { id, type: 'progress' | 'done' | 'error' }.
 */
import { ALL_FORMATS, AudioSampleSink, BlobSource, CanvasSink, Input } from 'mediabunny'
import { detectShots, refineShotEdges, type SampledFrame } from './shots'
import { silentRangesFromRms } from './silences'
import { KEYFRAME_W, SAMPLE_H, SAMPLE_W, THUMB_W, sampleTimes, type FrameResult, type StructureOptions, type StructureResult } from './structureTypes'

const post = (m: unknown, transfer?: Transferable[]) => (self as unknown as Worker).postMessage(m, transfer ?? [])
const toDataUrl = (b: Blob) => new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = () => rej(r.error); r.readAsDataURL(b) })
const fail = (code: string, message: string) => Object.assign(new Error(message), { code })
const aborted = new Set<number>()

async function openVideo(file: Blob) {
  const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS })
  const track = await input.getPrimaryVideoTrack()
  if (!track) throw fail('no-video', 'This file has no video track.')
  if (!(await track.canDecode())) throw fail('cannot-decode', 'This browser cannot decode this video’s codec.')
  return { input, track }
}

async function jpeg(canvas: OffscreenCanvas | HTMLCanvasElement, w: number, q: number): Promise<Blob> {
  const ratio = canvas.height / canvas.width
  const out = new OffscreenCanvas(w, Math.max(1, Math.round(w * ratio)))
  out.getContext('2d')!.drawImage(canvas as CanvasImageSource, 0, 0, out.width, out.height)
  return out.convertToBlob({ type: 'image/jpeg', quality: q })
}

async function structure(id: number, file: Blob, o: StructureOptions): Promise<StructureResult> {
  const { input, track } = await openVideo(file)
  const width = await track.getDisplayWidth()
  const height = await track.getDisplayHeight()
  const durationSec = await input.computeDuration()
  const first = await track.getFirstTimestamp()
  const times = sampleTimes(durationSec, o).map((t) => t + Math.max(0, first))

  // 1. small frames for shot detection
  const small = new OffscreenCanvas(SAMPLE_W, SAMPLE_H)
  const sctx = small.getContext('2d', { willReadFrequently: true })!
  const frames: SampledFrame[] = []
  const sink = new CanvasSink(track, { width: SAMPLE_W, height: SAMPLE_H, fit: 'fill' })
  let i = 0
  for await (const wc of sink.canvasesAtTimestamps(times)) {
    if (aborted.has(id)) throw fail('aborted', 'Cancelled')
    if (wc) {
      sctx.drawImage(wc.canvas as CanvasImageSource, 0, 0, SAMPLE_W, SAMPLE_H)
      frames.push({ t: times[i] - Math.max(0, first), width: SAMPLE_W, height: SAMPLE_H, data: sctx.getImageData(0, 0, SAMPLE_W, SAMPLE_H).data })
    }
    i++
    if (i % 4 === 0 || i === times.length) post({ id, type: 'progress', stage: 'frames', progress: i / times.length })
  }
  if (frames.length < 2 && durationSec > 1) throw fail('few-frames', 'Too few frames could be read from this video.')
  let shots = detectShots(frames, durationSec)

  // 1b. the coarse samples only say a cut lies between two of them: look at closely spaced frames around each cut to place it exactly
  const step = 1 / 25
  const coarse = Math.max(0.5, durationSec / (o.maxFrames ?? 240))
  const fineTimes = [...new Set(shots.slice(1, 61).flatMap((s) => Array.from({ length: Math.ceil((2 * coarse) / step) + 1 }, (_, k) => Math.round((Math.max(0, s.startSec - coarse) + k * step) * 1000) / 1000)))].filter((t) => t < durationSec).sort((a, b) => a - b)
  if (fineTimes.length) {
    const fine: SampledFrame[] = []
    let n = 0
    for await (const wc of sink.canvasesAtTimestamps(fineTimes.map((t) => t + Math.max(0, first)))) {
      if (aborted.has(id)) throw fail('aborted', 'Cancelled')
      if (wc) {
        sctx.drawImage(wc.canvas as CanvasImageSource, 0, 0, SAMPLE_W, SAMPLE_H)
        fine.push({ t: fineTimes[n], width: SAMPLE_W, height: SAMPLE_H, data: sctx.getImageData(0, 0, SAMPLE_W, SAMPLE_H).data })
      }
      n++
    }
    shots = refineShotEdges(shots, fine, coarse)
  }

  // 2. one larger picture per scene, and a thumbnail from it
  const bigSink = new CanvasSink(track, { width: Math.min(KEYFRAME_W, width), fit: 'contain' })
  const thumbs: StructureResult['thumbs'] = []
  const keyframes: StructureResult['keyframes'] = []
  for (const [n, s] of shots.entries()) {
    if (aborted.has(id)) throw fail('aborted', 'Cancelled')
    const wc = await bigSink.getCanvas(Math.max(0, s.keyFrameSec) + Math.max(0, first))
    if (wc) {
      keyframes.push({ atSec: s.keyFrameSec, blob: await jpeg(wc.canvas as OffscreenCanvas, Math.min(KEYFRAME_W, width), 0.85) })
      thumbs.push({ atSec: s.keyFrameSec, url: await toDataUrl(await jpeg(wc.canvas as OffscreenCanvas, THUMB_W, 0.7)) })
    }
    post({ id, type: 'progress', stage: 'keyframes', progress: (n + 1) / shots.length })
  }

  // 3. sound level per 50 ms (streamed, so a long video never holds its whole audio)
  const audio = await input.getPrimaryAudioTrack()
  let audioReadable = false
  let silences: StructureResult['silences'] = []
  if (audio && (await audio.canDecode())) {
    const WIN = 0.05
    const sums = new Float64Array(Math.ceil(durationSec / WIN) + 2)
    const counts = new Uint32Array(sums.length)
    for await (const sample of new AudioSampleSink(audio).samples()) {
      if (aborted.has(id)) { sample.close(); throw fail('aborted', 'Cancelled') }
      const buf = new Float32Array(sample.numberOfFrames)
      sample.copyTo(buf, { planeIndex: 0, format: 'f32-planar' })
      for (let k = 0; k < buf.length; k++) {
        const w = Math.floor((sample.timestamp + k / sample.sampleRate) / WIN)
        if (w >= 0 && w < sums.length) { sums[w] += buf[k] * buf[k]; counts[w]++ }
      }
      sample.close()
    }
    const rms = Array.from(sums, (s, k) => (counts[k] ? Math.sqrt(s / counts[k]) : 0)).slice(0, Math.ceil(durationSec / WIN))
    silences = silentRangesFromRms(rms, WIN)
    audioReadable = true
    post({ id, type: 'progress', stage: 'audio', progress: 1 })
  }
  return { durationSec, width, height, hasAudio: !!audio, audioReadable, shots, thumbs, keyframes, silences, framesSampled: frames.length, engine: 'webcodecs-worker' }
}

async function frame(file: Blob, atSec: number): Promise<FrameResult> {
  const { input, track } = await openVideo(file)
  const first = Math.max(0, await track.getFirstTimestamp())
  const w = Math.min(KEYFRAME_W, await track.getDisplayWidth())
  const wc = await new CanvasSink(track, { width: w, fit: 'contain' }).getCanvas(atSec + first)
  void input
  if (!wc) throw fail('no-frame', 'No picture at that time.')
  return { atSec, keyframe: await jpeg(wc.canvas as OffscreenCanvas, w, 0.85), thumb: await toDataUrl(await jpeg(wc.canvas as OffscreenCanvas, THUMB_W, 0.7)) }
}

self.onmessage = async (e: MessageEvent<{ id: number; op: 'structure' | 'frame' | 'cancel'; file?: Blob; options?: StructureOptions; atSec?: number }>) => {
  const { id, op } = e.data
  if (op === 'cancel') { aborted.add(id); return }
  try {
    const result = op === 'frame' ? await frame(e.data.file!, e.data.atSec ?? 0) : await structure(id, e.data.file!, e.data.options ?? {})
    post({ id, type: 'done', result })
  } catch (err) {
    post({ id, type: 'error', code: (err as { code?: string }).code ?? 'failed', message: err instanceof Error ? err.message : String(err) })
  } finally { aborted.delete(id) }
}
