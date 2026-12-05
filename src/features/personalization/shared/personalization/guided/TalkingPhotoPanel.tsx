import { useRef, useState } from 'react'
import { Smile } from 'lucide-react'
import { ModalVideoViewer } from './ModalVideoViewer'
import { C, badgeStyle, hintStyle, inputStyle, labelStyle, panelStyle, primaryButtonStyle, secondaryButtonStyle } from './tokens'
import { FaceTrackingEngine, createMediaPipeDetector, type FaceAssessment, type TrackedFace } from '../localAI/face/FaceTrackingEngine'
import { AUDIO2FACE, AudioToFaceEngine, createOrtRunner, fetchModelBytes } from '../localAI/face/AudioToFaceEngine'
import { drawTalkingFrame, mouthGeometry, recordTalkingPhoto, type MouthGeometry } from '../localAI/face/talkingPhoto'
import { decodeToMono } from '../localAI/audio/decodeToMono'
import { KOKORO_VOICES } from '../localAI/voice/LocalVoiceEngine'
import { useLocalVoice } from '../localAI/voice/useLocalVoice'

const MAX_SIDE = 720

/**
 * Talking photo (basic, experimental): upload an authorized photo, add speech (typed and spoken by the free local voice, or your own audio file), and get a
 * short video where the mouth moves with the speech. This is simple 2D mouth animation, not realistic lip sync and not a re-rendering of a real video.
 * Everything runs in this browser. The video carries an "AI-generated" label. Only use photos of people who have given permission.
 */
export function TalkingPhotoPanel({ defaultOpen = false }: { defaultOpen?: boolean } = {}): React.JSX.Element {
  const { ensure, state } = useLocalVoice()
  const [open, setOpen] = useState(defaultOpen)
  const [consent, setConsent] = useState(false)
  const [script, setScript] = useState('Hi, I made this video for you.')
  const [voice, setVoice] = useState(KOKORO_VOICES[0].id)
  const [faces, setFaces] = useState<TrackedFace[]>([])
  const [faceIdx, setFaceIdx] = useState(0)
  const [assessment, setAssessment] = useState<FaceAssessment | null>(null)
  const [audioFile, setAudioFile] = useState<File | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [videoUrl, setVideoUrl] = useState<string | null>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const photo = useRef<{ base: HTMLCanvasElement; size: { w: number; h: number }; geometry: MouthGeometry } | null>(null)
  const tracker = useRef<FaceTrackingEngine | null>(null)
  const ctl = useRef<AbortController | null>(null)

  const run = async (label: string, fn: () => Promise<void>) => {
    setBusy(label); setError(null)
    try { await fn() } catch (e) { if ((e as Error)?.name !== 'AbortError') setError(e instanceof Error ? e.message : String(e)); else setError((e as Error).message) } finally { setBusy(null) }
  }

  const geometryFor = (f: TrackedFace) => {
    const p = photo.current!; p.geometry = mouthGeometry(f.landmarks, p.size.w, p.size.h)
    const c = canvas.current; if (c) { c.width = p.size.w; c.height = p.size.h; drawTalkingFrame(c.getContext('2d')!, p.base, p.geometry, 0, p.size) }
  }

  const onPhoto = (file: File | undefined) => file && run('Finding the face…', async () => {
    setVideoUrl(null); setFaces([]); setAssessment(null)
    const bmp = await createImageBitmap(file)
    const k = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height))
    const size = { w: Math.round(bmp.width * k), h: Math.round(bmp.height * k) }
    const base = document.createElement('canvas'); base.width = size.w; base.height = size.h
    base.getContext('2d')!.drawImage(bmp, 0, 0, size.w, size.h)
    tracker.current ??= new FaceTrackingEngine(await createMediaPipeDetector())
    const { face, faces: all, assessment: a } = await tracker.current.pick(base)
    photo.current = { base, size, geometry: mouthGeometry(face.landmarks, size.w, size.h) }
    setFaces(all); setFaceIdx(0); setAssessment(a); geometryFor(face)
  })

  const pickFace = (i: number) => {
    const f = faces[i]; if (!f || !photo.current) return
    setFaceIdx(i); setAssessment(null)
    void import('../localAI/face/FaceTrackingEngine').then(({ assessFace }) => setAssessment(assessFace(f)))
    geometryFor(f)
  }

  const animate = () => run('Preparing…', async () => {
    if (!photo.current) throw new Error('Add a photo first.')
    ctl.current = new AbortController(); setVideoUrl(null)
    let samples: Float32Array, rate: number
    if (audioFile) {
      setBusy('Reading the audio…')
      const url = URL.createObjectURL(audioFile)
      try { const d = await decodeToMono(url); samples = d.samples; rate = d.sampleRate } finally { URL.revokeObjectURL(url) }
    } else {
      const e = await ensure()
      if (!e.modelState().consent && !(await Promise.resolve(window.confirm('Speaking needs a one-time 93 MB voice model, downloaded to this browser. Download now?')))) throw new Error('The voice model was not downloaded.')
      setBusy('Speaking…'); await e.prepare()
      const r = await e.synthesize({ script, profile: null, voice, speed: 1 })
      samples = r.samples; rate = r.sampleRate
    }
    setBusy(`Downloading the face model (${AUDIO2FACE.sizeMB} MB, once)…`)
    const runner = await createOrtRunner(await fetchModelBytes({ onProgress: (m) => setBusy(m), signal: ctl.current.signal }))
    const anim = await new AudioToFaceEngine(runner).animate(samples, rate, { signal: ctl.current.signal, onProgress: (d, t) => setBusy(`Animating ${d} of ${t}…`) })
    await runner.dispose()
    setBusy('Recording (takes as long as the speech)…')
    const p = photo.current
    const blob = await recordTalkingPhoto({ image: p.base, imageSize: p.size, geometry: p.geometry, animation: anim, audio: { samples, sampleRate: rate }, canvas: canvas.current ?? document.createElement('canvas'), // collapsing the panel unmounts the preview; recording still works on a detached canvas
       signal: ctl.current.signal })
    if (blob) setVideoUrl(URL.createObjectURL(blob))
  })

  const ready = consent && !!photo.current && assessment !== null
  return (
    <div data-testid="talking-panel" style={{ ...panelStyle, padding: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <Smile size={14} color={C.cyan} aria-hidden />
        <button type="button" data-testid="talking-toggle" aria-expanded={open} onClick={() => setOpen((v) => !v)} style={{ ...secondaryButtonStyle, minHeight: 28, fontSize: 11, padding: '0 10px', flex: 1, textAlign: 'left' }}>Talking photo (practice preview)</button>
        <span style={badgeStyle('muted')}>Practice</span>
      </div>
      {open && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <label style={{ display: 'flex', gap: 6, alignItems: 'flex-start', fontSize: 11, color: C.text }}>
            <input type="checkbox" data-testid="talking-consent" checked={consent} onChange={(e) => setConsent(e.target.checked)} style={{ marginTop: 2, accentColor: C.cyan }} />
            <span>I have permission from the person in the photo to animate their likeness, and from the speaker to use their voice or audio.</span>
          </label>
          <label style={labelStyle} htmlFor="talking-photo-file">Photo</label>
          <input id="talking-photo-file" data-testid="talking-photo-file" type="file" accept="image/*" disabled={!consent || busy !== null} onChange={(e) => { void onPhoto(e.target.files?.[0]); e.target.value = '' }} />
          {faces.length > 1 && (
            <label style={{ fontSize: 11, color: C.text }}>Several faces found. Animate face{' '}
              <select data-testid="talking-face" value={faceIdx} onChange={(e) => pickFace(Number(e.target.value))} style={{ ...inputStyle, minHeight: 24, width: 'auto', fontSize: 11 }}>
                {faces.map((f, i) => <option key={i} value={i}>{i + 1}{i === 0 ? ' (largest)' : ''}</option>)}
              </select>
            </label>
          )}
          {assessment && !assessment.ok && <div role="alert" data-testid="talking-assess" style={{ color: '#fcd34d', fontSize: 11 }}>{assessment.reasons.join(' ')}</div>}
          <canvas ref={canvas} data-testid="talking-canvas" style={{ maxWidth: '100%', borderRadius: 8, display: photo.current ? 'block' : 'none' }} />
          <label style={labelStyle} htmlFor="talking-script">What it says</label>
          <textarea id="talking-script" data-testid="talking-script" rows={2} value={script} onChange={(e) => setScript(e.target.value)} disabled={!!audioFile} style={{ ...inputStyle, padding: 8, resize: 'vertical' }} />
          <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
            <select data-testid="talking-voice" aria-label="Voice" value={voice} onChange={(e) => setVoice(e.target.value)} disabled={!!audioFile} style={{ ...inputStyle, minHeight: 26, width: 'auto', fontSize: 11 }}>{KOKORO_VOICES.map((v) => <option key={v.id} value={v.id}>{v.label}</option>)}</select>
            <label style={{ fontSize: 11, color: C.text }}>or your own audio <input data-testid="talking-audio-file" type="file" accept="audio/*" onChange={(e) => setAudioFile(e.target.files?.[0] ?? null)} /></label>
          </div>
          <div style={{ display: 'flex', gap: 6 }}>
            <button type="button" data-testid="talking-run" disabled={!ready || busy !== null || (assessment ? !assessment.ok : false)} onClick={() => void animate()} style={{ ...primaryButtonStyle, minHeight: 30, fontSize: 12 }}>{busy ?? 'Make the talking photo'}</button>
            {busy && <button type="button" data-testid="talking-cancel" onClick={() => ctl.current?.abort()} style={{ ...secondaryButtonStyle, minHeight: 30, fontSize: 11 }}>Cancel</button>}
          </div>
          {videoUrl && (
            <div data-testid="talking-result" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <ModalVideoViewer src={videoUrl} autoplay={false} loop={false} maxHeight="50vh" ariaLabel="Talking photo video" />
              <a data-testid="talking-download" href={videoUrl} download="talking-photo.webm" style={{ ...hintStyle, color: C.cyan }}>Download video (WebM)</a>
            </div>
          )}
          {error && <div role="alert" data-testid="talking-error" style={{ color: '#fca5a5', fontSize: 11 }}>{error}</div>}
          <p style={{ ...hintStyle, margin: 0 }}>
            A free practice preview in your browser: simple cartoon-style mouth movement, not realistic lip sync and not meant for sending to clients. Use it to try scripts and timing. Works best with a front-facing photo and a closed or neutral mouth. The video is labelled “AI-generated”.
            Face animation: LAM Audio2Expression via enconvo/avatar-lipsync-1-onnx (Apache-2.0); face finding: MediaPipe. {state?.consent ? '' : 'The voice model downloads only if you use the typed script.'}
          </p>
        </div>
      )}
    </div>
  )
}
