/**
 * Smart Speech quality checks. Every check computes its result from the real inputs (the script, the audio samples, the timing, the
 * captions, the layers, the probed file); none returns a predetermined pass. What cannot be checked with the inputs given is reported
 * as 'not-checked', and anything a person must judge (pronunciation) is 'review', never 'pass'.
 */
import type { SpeechTrackInfo } from '../../preview/audioMix'
import type { CaptionCue } from '../../preview/captions'
import { isBlackFrame, type AudioLevels, type FrameStat } from './mediaStats'

export type QaStatus = 'pass' | 'warn' | 'fail' | 'review' | 'not-checked'
/**
 * What the person can do about a check, from the panel. `verify` runs a measurement that needs a download (the size is shown first),
 * `regenerate` speaks the line again, `open` goes to the place where it is edited, `fix` makes the one safe change itself.
 */
export type QaActionKind = 'fix' | 'regenerate' | 'open' | 'verify'
export interface QaAction { kind: QaActionKind; /** What the app does when pressed (see guided/qaActions.ts). */ op: string; label: string; /** What it acts on: a layer id, a track id, a screen. */ target?: string; /** Download size to show before the button runs. */ sizeMB?: number }
export interface QaCheck {
  id: string
  label: string
  status: QaStatus
  detail: string
  fix?: string
  /** A hard error: the render is blocked and cannot be overridden (a raw {{token}} in the video, an asset that cannot be read). */
  hard?: boolean
  action?: QaAction
}

export interface ProbeResult {
  hasVideo: boolean
  hasAudio: boolean
  durationSec: number
  videoDurationSec?: number
  audioDurationSec?: number
  videoCodec?: string
  audioCodec?: string
  /** Container name read from the file (mp4, webm, ...). */
  container?: string
  /** Brightness of the first, middle and last decoded frames. Absent when frames could not be decoded. */
  frames?: ReadonlyArray<FrameStat>
  /** Level of the decoded audio. Absent when audio could not be decoded. */
  audioLevels?: AudioLevels
}

export interface QaInput {
  /** The line as it will be spoken, after personalization. */
  script: string
  /** Words that must be spoken for this recipient (name, business, offer, CTA). */
  expected?: Record<string, string | undefined>
  /** The audio that will be heard (mono). */
  samples?: Float32Array
  sampleRate?: number
  timing?: SpeechTrackInfo
  /** When the line starts in the video, and how long the scene lasts. */
  startSec?: number
  sceneSec?: number
  captions?: readonly CaptionCue[]
  videoSec?: number
  /** Independent transcription of the audio (Whisper), when available. */
  heardText?: string
  /** What the exported file really contains. */
  probe?: ProbeResult
  /** Length the timing plan promised for the export. */
  planSec?: number
  /** Length the preview played (the project's own length), to compare with the file. */
  previewSec?: number
  /** False when the project asked for no sound at all, so a missing audio stream is not an error. Default true. */
  audioExpected?: boolean
  /** Other voiceover windows, for overlap detection. */
  otherWindows?: ReadonlyArray<{ startSec: number; endSec: number }>
  /** Visual layers and the time (seconds) their words are spoken. */
  layerCues?: ReadonlyArray<{ layerId: string; shownAtSec: number; spokenAtSec: number | null }>
}

const norm = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[\p{M}\p{P}\p{S}\s]+/gu, '')
const words = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[\p{M}\p{P}\p{S}]+/gu, ' ').split(/\s+/).filter(Boolean)

export function audioStats(samples: Float32Array): { rms: number; peak: number; clippedFraction: number } {
  let sum = 0, peak = 0, clipped = 0
  for (const v of samples) { sum += v * v; const a = Math.abs(v); if (a > peak) peak = a; if (a >= 0.999) clipped++ }
  return { rms: samples.length ? Math.sqrt(sum / samples.length) : 0, peak, clippedFraction: samples.length ? clipped / samples.length : 0 }
}

export function runSpeechQa(i: QaInput): QaCheck[] {
  const out: QaCheck[] = []
  const add = (c: QaCheck) => out.push(c)

  const tokens = i.script.match(/\{\{[^}]*\}\}/g)
  add(tokens
    ? { id: 'tokens', label: 'Personalization filled in', status: 'fail', detail: `Unresolved: ${[...new Set(tokens)].join(', ')}.`, fix: 'Fill in these values for the recipient or use a fallback line.' }
    : { id: 'tokens', label: 'Personalization filled in', status: 'pass', detail: 'No {{tokens}} left in the spoken line.' })

  if (i.samples && i.sampleRate) {
    const s = audioStats(i.samples)
    add(s.rms < 0.005
      ? { id: 'silent', label: 'Audio is not silent', status: 'fail', detail: `Level ${s.rms.toFixed(4)} (RMS) is effectively silent.`, fix: 'Generate the speech again or pick another voice.' }
      : { id: 'silent', label: 'Audio is not silent', status: 'pass', detail: `Level ${s.rms.toFixed(3)} (RMS), peak ${s.peak.toFixed(2)}.` })
    add(s.clippedFraction > 0.001
      ? { id: 'clip', label: 'Audio is not clipped', status: 'warn', detail: `${(s.clippedFraction * 100).toFixed(2)}% of samples are at full scale.`, fix: 'Lower the voiceover volume.' }
      : { id: 'clip', label: 'Audio is not clipped', status: 'pass', detail: `Peak ${s.peak.toFixed(2)}.` })
  } else add({ id: 'silent', label: 'Audio is not silent / clipped', status: 'not-checked', detail: 'No audio was given to check.' })

  if (i.timing) {
    const t = i.timing
    add(t.source === 'estimated' || !t.verified
      ? { id: 'timing', label: 'Word timing is measured', status: 'review', detail: 'The timing is estimated, not measured, so captions and visuals are not synchronised.', fix: 'Verify the timing (downloads a speech recogniser).' }
      : { id: 'timing', label: 'Word timing is measured', status: t.confidence < 0.5 ? 'warn' : 'pass', detail: `Source: ${t.source}, confidence ${t.confidence.toFixed(2)}.`, ...(t.confidence < 0.5 ? { fix: 'Listen to the line and correct the timing by hand.' } : {}) })
    const last = t.words.length ? t.words[t.words.length - 1].endSec : 0
    if (i.sceneSec !== undefined) {
      const end = (i.startSec ?? 0) + last
      add(end > i.sceneSec + 0.01
        ? { id: 'overflow', label: 'Speech fits its scene', status: 'fail', detail: `The speech ends at ${end.toFixed(2)} s but the scene ends at ${i.sceneSec.toFixed(2)} s.`, fix: 'Shorten the line, speed it up a little, or allow the video to run longer.' }
        : { id: 'overflow', label: 'Speech fits its scene', status: 'pass', detail: `Ends at ${end.toFixed(2)} s of ${i.sceneSec.toFixed(2)} s.` })
    }
    if (i.otherWindows?.length) {
      const a = { startSec: i.startSec ?? 0, endSec: (i.startSec ?? 0) + last }
      const clash = i.otherWindows.find((w) => w.startSec < a.endSec - 0.01 && w.endSec > a.startSec + 0.01)
      add(clash
        ? { id: 'overlap', label: 'No overlapping narration', status: 'warn', detail: `Overlaps another voiceover at ${clash.startSec.toFixed(1)}-${clash.endSec.toFixed(1)} s.`, fix: 'Move one of the voiceovers.' }
        : { id: 'overlap', label: 'No overlapping narration', status: 'pass', detail: 'No other voiceover plays at the same time.' })
    }
  }

  if (i.captions) {
    const vs = i.videoSec
    const outside = vs === undefined ? [] : i.captions.filter((c) => c.end > vs + 0.01 || c.start < -0.01)
    add(vs === undefined
      ? { id: 'captionBounds', label: 'Captions inside the video', status: 'not-checked', detail: 'The video length is not known.' }
      : outside.length
        ? { id: 'captionBounds', label: 'Captions inside the video', status: 'fail', detail: `${outside.length} caption${outside.length === 1 ? '' : 's'} run past the end of the video.`, fix: 'Move the voiceover earlier or extend the video.' }
        : { id: 'captionBounds', label: 'Captions inside the video', status: 'pass', detail: `${i.captions.length} captions end by ${Math.max(0, ...i.captions.map((c) => c.end)).toFixed(2)} s.` })
    // every cue must have start < end and not begin before the previous one ended (nothing to draw otherwise)
    const bad = i.captions.filter((c, k) => !(c.start < c.end) || !Number.isFinite(c.start) || !Number.isFinite(c.end) || (k > 0 && c.start < Math.max(...i.captions.slice(0, k).map((p) => p.end)) - 0.001))
    add(bad.length
      ? { id: 'captionOrder', label: 'Caption times are valid', status: 'fail', detail: `${bad.length} caption${bad.length === 1 ? '' : 's'} end before they start or overlap the one before.`, fix: 'Re-time the captions from the speech.' }
      : { id: 'captionOrder', label: 'Caption times are valid', status: 'pass', detail: 'Each caption starts before it ends and after the previous one.' })
    const cw = new Set(words(i.captions.map((c) => c.text).join(' ')))
    const sw = words(i.script)
    const hit = sw.filter((w) => cw.has(w)).length
    const frac = sw.length ? hit / sw.length : 1
    add(frac < 0.9
      ? { id: 'captionText', label: 'Captions match the spoken line', status: 'warn', detail: `${Math.round(frac * 100)}% of the spoken words appear in the captions.`, fix: 'Regenerate the captions from the current line.' }
      : { id: 'captionText', label: 'Captions match the spoken line', status: 'pass', detail: `${Math.round(frac * 100)}% of the spoken words appear in the captions.` })
  }

  if (i.expected) {
    for (const [key, value] of Object.entries(i.expected)) {
      if (!value?.trim()) continue
      const inScript = norm(i.script).includes(norm(value))
      if (!inScript) { add({ id: `say-${key}`, label: `Says the ${key}`, status: 'fail', detail: `"${value}" is not in the spoken line.`, fix: 'Add it to the line.' }); continue }
      if (i.heardText === undefined) add({ id: `say-${key}`, label: `Says the ${key}`, status: 'review', detail: `"${value}" is in the line; the audio was not transcribed, so it has not been heard.`, fix: 'Run the check on the finished audio.' })
      else if (norm(i.heardText).includes(norm(value))) add({ id: `say-${key}`, label: `Says the ${key}`, status: 'review', detail: `"${value}" was heard in the audio. A person should still listen to confirm the pronunciation.` })
      else add({ id: `say-${key}`, label: `Says the ${key}`, status: 'review', detail: `The recogniser did not hear "${value}" (it heard "${i.heardText.slice(0, 80)}"). Brand names are often misheard, so listen before deciding.`, fix: 'Listen to the line; add a pronunciation if it is wrong.' })
    }
  }

  if (i.layerCues?.length) {
    for (const c of i.layerCues) {
      if (c.spokenAtSec === null) { add({ id: `cue-${c.layerId}`, label: `${c.layerId} appears when spoken`, status: 'review', detail: 'Its words are never spoken, so it was left where it was.' }); continue }
      const dt = c.shownAtSec - c.spokenAtSec
      add(Math.abs(dt) > 0.3
        ? { id: `cue-${c.layerId}`, label: `${c.layerId} appears when spoken`, status: 'warn', detail: `Shown at ${c.shownAtSec.toFixed(2)} s, spoken at ${c.spokenAtSec.toFixed(2)} s (${dt > 0 ? '+' : ''}${dt.toFixed(2)} s).`, fix: 'Re-sync the on-screen items to the speech.' }
        : { id: `cue-${c.layerId}`, label: `${c.layerId} appears when spoken`, status: 'pass', detail: `Within ${Math.abs(dt).toFixed(2)} s of the spoken words.` })
    }
  }

  if (i.probe) out.push(...exportChecks({ probe: i.probe, planSec: i.planSec, previewSec: i.previewSec, audioExpected: i.audioExpected }))
  return out
}

export function qaSummary(checks: readonly QaCheck[]): { fail: number; warn: number; review: number; pass: number; notChecked: number; ok: boolean } {
  const n = (s: QaStatus) => checks.filter((c) => c.status === s).length
  return { fail: n('fail'), warn: n('warn'), review: n('review'), pass: n('pass'), notChecked: n('not-checked'), ok: n('fail') === 0 }
}

/**
 * Checks of the file that was really exported. A file that cannot be read at all (`probe` null) is one failed check. Parts that could not
 * be decoded in this browser are 'not-checked', never passed.
 */
export function exportChecks(i: { probe: ProbeResult | null; planSec?: number; previewSec?: number; audioExpected?: boolean }): QaCheck[] {
  const out: QaCheck[] = []
  const add = (c: QaCheck) => out.push(c)
  const p = i.probe
  if (!p) return [{ id: 'container', label: 'File can be opened', status: 'fail', detail: 'The exported file could not be read back. It may be damaged.', fix: 'Render again.', hard: true, action: { kind: 'regenerate', op: 'renderAgain', label: 'Render again' } }]
  add({ id: 'container', label: 'File can be opened', status: 'pass', detail: `${p.container ?? 'Container'} read back, ${p.durationSec.toFixed(2)} s.` })
  add(p.hasVideo ? { id: 'videoStream', label: 'Video stream present', status: 'pass', detail: `${p.videoCodec ?? 'video'}, ${p.videoDurationSec?.toFixed(2) ?? p.durationSec.toFixed(2)} s.` } : { id: 'videoStream', label: 'Video stream present', status: 'fail', detail: 'The file has no video track.', fix: 'Export again.', action: { kind: 'regenerate', op: 'renderAgain', label: 'Render again' } })
  const audioExpected = i.audioExpected !== false
  if (p.hasAudio) add({ id: 'audioStream', label: 'Audio stream present', status: 'pass', detail: `${p.audioCodec ?? 'audio'}, ${p.audioDurationSec?.toFixed(2) ?? p.durationSec.toFixed(2)} s.` })
  else if (audioExpected) add({ id: 'audioStream', label: 'Audio stream present', status: 'fail', detail: 'The file has no audio track.', fix: 'Export again; check that the voiceover is not muted.', action: { kind: 'regenerate', op: 'renderAgain', label: 'Render again' } })
  else add({ id: 'audioStream', label: 'Audio stream present', status: 'pass', detail: 'The project has no sound, and the file has none.' })
  if (i.planSec !== undefined) {
    const d = Math.abs(p.durationSec - i.planSec)
    add(d > 0.15 ? { id: 'duration', label: 'Length matches the plan', status: 'warn', detail: `The file is ${p.durationSec.toFixed(2)} s; the plan said ${i.planSec.toFixed(2)} s (${d.toFixed(2)} s apart).`, fix: 'Export again.', action: { kind: 'regenerate', op: 'renderAgain', label: 'Render again' } } : { id: 'duration', label: 'Length matches the plan', status: 'pass', detail: `${p.durationSec.toFixed(2)} s vs ${i.planSec.toFixed(2)} s.` })
  }
  if (i.previewSec !== undefined) {
    const d = Math.abs(p.durationSec - i.previewSec)
    add(d > 0.2 ? { id: 'previewDuration', label: 'Same length as the preview', status: 'warn', detail: `The preview plays ${i.previewSec.toFixed(2)} s but the file is ${p.durationSec.toFixed(2)} s.`, fix: 'Render again; if it persists, check the opening and closing scenes.', action: { kind: 'regenerate', op: 'renderAgain', label: 'Render again' } } : { id: 'previewDuration', label: 'Same length as the preview', status: 'pass', detail: `Preview ${i.previewSec.toFixed(2)} s, file ${p.durationSec.toFixed(2)} s.` })
  }
  if (p.audioDurationSec !== undefined && p.videoDurationSec !== undefined) {
    const drift = Math.abs(p.audioDurationSec - p.videoDurationSec)
    add(drift > 0.1 ? { id: 'drift', label: 'Audio and video stay in step', status: 'warn', detail: `Audio ${p.audioDurationSec.toFixed(2)} s vs video ${p.videoDurationSec.toFixed(2)} s.`, fix: 'Export again.', action: { kind: 'regenerate', op: 'renderAgain', label: 'Render again' } } : { id: 'drift', label: 'Audio and video stay in step', status: 'pass', detail: `${drift.toFixed(3)} s apart.` })
  }
  if (p.hasVideo) {
    if (!p.frames?.length) add({ id: 'blackFrames', label: 'No black frames', status: 'not-checked', detail: 'The frames could not be decoded in this browser, so the start, middle and end were not looked at.' })
    else {
      const black = p.frames.filter(isBlackFrame)
      const names = black.map((f) => f.label).join(', ')
      add(black.length === p.frames.length ? { id: 'blackFrames', label: 'No black frames', status: 'fail', detail: `Every sampled frame (${names}) is black.`, fix: 'Check that the source video loaded, then render again.', hard: true, action: { kind: 'regenerate', op: 'renderAgain', label: 'Render again' } }
        : black.length ? { id: 'blackFrames', label: 'No black frames', status: 'warn', detail: `The ${names} of the video ${black.length === 1 ? 'is' : 'are'} black.`, fix: 'If this is not a deliberate fade, trim the video or check the opening and closing scenes.', action: { kind: 'open', op: 'openScenes', label: 'Open scenes', target: 'scenes' } }
          : { id: 'blackFrames', label: 'No black frames', status: 'pass', detail: `Start, middle and end have picture (brightness ${p.frames.map((f) => Math.round(f.luma)).join(' / ')}).` })
    }
  }
  // Plays back: something of the file was actually decoded (a picture or sound), not only its headers read.
  {
    const gotFrames = !!p.frames?.length, gotAudio = !!p.audioLevels
    const wantsBoth = p.hasVideo && p.hasAudio
    add(gotFrames || gotAudio
      ? { id: 'playable', label: 'Plays back', status: wantsBoth && !(gotFrames && gotAudio) ? 'warn' : 'pass', detail: `Decoded ${[gotFrames ? `${p.frames!.length} picture${p.frames!.length === 1 ? '' : 's'}` : '', gotAudio ? 'the sound' : ''].filter(Boolean).join(' and ')} from the file${wantsBoth && !(gotFrames && gotAudio) ? `; the ${gotFrames ? 'sound' : 'picture'} could not be decoded in this browser` : ''}.` }
      : { id: 'playable', label: 'Plays back', status: 'not-checked', detail: 'The file opens, but this browser could not decode its picture or sound, so playback was not tried.' })
  }
  if (p.hasAudio) {
    const a = p.audioLevels
    if (!a) {
      add({ id: 'exportSilent', label: 'Audio is not silent', status: 'not-checked', detail: 'The audio could not be decoded in this browser, so its level was not measured.' })
      add({ id: 'exportClip', label: 'Audio is not clipped', status: 'not-checked', detail: 'The audio could not be decoded in this browser, so clipping was not measured.' })
    } else {
      add(a.rms < 0.003 && !audioExpected ? { id: 'exportSilent', label: 'Audio is not silent', status: 'pass', detail: 'No sound was planned for this video, and the file is silent as planned.' }
        : a.rms < 0.003 ? { id: 'exportSilent', label: 'Audio is not silent', status: 'fail', detail: `The exported audio is silent (level ${a.rms.toFixed(4)}).`, fix: 'Check the volumes and mute buttons in the audio mix, then render again.', action: { kind: 'open', op: 'openAudio', label: 'Open audio mix', target: 'audio' } }
        : a.silentFraction > 0.9 ? { id: 'exportSilent', label: 'Audio is not silent', status: 'warn', detail: `${Math.round(a.silentFraction * 100)}% of the exported audio is silent.`, fix: 'Check that the voiceover is inside the video.', action: { kind: 'open', op: 'openAudio', label: 'Open audio mix', target: 'audio' } }
          : { id: 'exportSilent', label: 'Audio is not silent', status: 'pass', detail: `Level ${a.rms.toFixed(3)} (RMS), ${Math.round(a.silentFraction * 100)}% silent windows.` })
      add(a.clippedFraction > 0.001 ? { id: 'exportClip', label: 'Audio is not clipped', status: 'warn', detail: `${(a.clippedFraction * 100).toFixed(2)}% of the exported samples are at full scale.`, fix: 'Lower the volumes in the audio mix.', action: { kind: 'open', op: 'openAudio', label: 'Open audio mix', target: 'audio' } } : { id: 'exportClip', label: 'Audio is not clipped', status: 'pass', detail: `Peak ${a.peak.toFixed(2)}.` })
    }
  }
  return out
}
