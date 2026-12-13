/**
 * Face tracking for the talking photo: find faces, pick one (automatically or by the person), and say when the result is not good enough to use.
 * MediaPipe Face Landmarker (478 landmarks) in the browser, on WebAssembly. The detector is injected so the selection and quality rules are testable.
 */
import { blockMediaPipeTelemetry } from '../mediapipeTelemetry'

export interface Landmark { x: number; y: number; z?: number }
export interface TrackedFace {
  index: number
  landmarks: Landmark[]
  /** Normalized bounding box (0-1 of the image). */
  box: { x: number; y: number; w: number; h: number }
  /** Share of the image area the face covers. */
  area: number
}

export interface FaceDetector { detect(image: CanvasImageSource): Promise<Landmark[][]> }

export interface FaceAssessment { ok: boolean; reasons: string[] }

/** A face that is too small, cut off by the image edge, or turned away animates badly; say so instead of producing a bad video. */
export const FACE_RULES = { minArea: 0.02, minWidth: 0.12, edgeMargin: 0.01, maxYawRatio: 0.35 } as const

export function boxOf(lm: Landmark[]): TrackedFace['box'] {
  let x0 = 1, y0 = 1, x1 = 0, y1 = 0
  for (const p of lm) { if (p.x < x0) x0 = p.x; if (p.x > x1) x1 = p.x; if (p.y < y0) y0 = p.y; if (p.y > y1) y1 = p.y }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }
}

/** How far the head is turned: nose tip offset from the midpoint of the cheeks, as a share of face width (0 = frontal). */
export function yawRatio(lm: Landmark[]): number {
  const left = lm[234], right = lm[454], nose = lm[1]
  if (!left || !right || !nose) return 0
  const width = Math.abs(right.x - left.x) || 1e-6
  return Math.abs(nose.x - (left.x + right.x) / 2) / width
}

export function assessFace(f: TrackedFace): FaceAssessment {
  const reasons: string[] = []
  if (f.area < FACE_RULES.minArea || f.box.w < FACE_RULES.minWidth) reasons.push('The face is too small in the photo. Use a closer photo.')
  const m = FACE_RULES.edgeMargin
  if (f.box.x < m || f.box.y < m || f.box.x + f.box.w > 1 - m || f.box.y + f.box.h > 1 - m) reasons.push('The face touches the edge of the photo. Use a photo with more room around the face.')
  if (yawRatio(f.landmarks) > FACE_RULES.maxYawRatio) reasons.push('The face is turned away. Use a photo where the person looks at the camera.')
  return { ok: reasons.length === 0, reasons }
}

export class FaceTrackingEngine {
  constructor(private detector: FaceDetector) {}

  /** All faces, largest first (`index` is the position in that order, so the person can pick another one). */
  async findFaces(image: CanvasImageSource): Promise<TrackedFace[]> {
    const raw = await this.detector.detect(image)
    return raw
      .map((landmarks) => { const box = boxOf(landmarks); return { landmarks, box, area: box.w * box.h } })
      .sort((a, b) => b.area - a.area)
      .map((f, index) => ({ ...f, index }))
  }

  /** The face to animate: the one the person chose, else the largest. Throws a plain message when there is none. */
  async pick(image: CanvasImageSource, choice?: number): Promise<{ face: TrackedFace; faces: TrackedFace[]; assessment: FaceAssessment }> {
    const faces = await this.findFaces(image)
    if (!faces.length) throw new Error('No face was found in this photo. Use a clear, front-facing photo.')
    const face = faces[choice !== undefined && faces[choice] ? choice : 0]
    return { face, faces, assessment: assessFace(face) }
  }
}

export const FACE_MODEL = {
  url: 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task',
  sizeMB: 3.8,
  wasmPath: '/mediapipe/wasm',
} as const

/** Real detector: @mediapipe/tasks-vision, imported on first use. Asks before fetching the 3.8 MB model. */
export async function createMediaPipeDetector(o: { confirmDownload?: () => Promise<boolean> | boolean } = {}): Promise<FaceDetector & { close(): void }> {
  const ok = o.confirmDownload ? await o.confirmDownload() : (typeof globalThis.confirm === 'function' && globalThis.confirm(`Finding the face runs in this browser and needs a one-time ${FACE_MODEL.sizeMB} MB model from Google (MediaPipe). Your photo stays on your device. Download now?`))
  if (!ok) throw Object.assign(new Error('The face model was not downloaded.'), { name: 'AbortError' })
  blockMediaPipeTelemetry()
  const { FaceLandmarker, FilesetResolver } = await import('@mediapipe/tasks-vision')
  const fileset = await FilesetResolver.forVisionTasks(FACE_MODEL.wasmPath)
  const lm = await FaceLandmarker.createFromOptions(fileset, { baseOptions: { modelAssetPath: FACE_MODEL.url, delegate: 'CPU' }, runningMode: 'IMAGE', numFaces: 4 })
  return {
    async detect(image) {
      const res = lm.detect(image as never)
      return res.faceLandmarks.map((f) => f.map((p) => ({ x: p.x, y: p.y, z: p.z })))
    },
    close() { lm.close() },
  }
}
