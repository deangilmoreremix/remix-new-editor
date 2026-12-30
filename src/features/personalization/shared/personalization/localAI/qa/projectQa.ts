/**
 * Quality checks over the whole Personalization project as it is now: the resolved text, the pictures and audio files, the voiceover
 * windows, the captions, the language, the timing and the session's network use. Everything is computed from the state handed in;
 * what cannot be known from it is 'not-checked' (with the action that would check it), and pronunciation is only ever 'review'.
 */
import type { AudioTrack } from '../../preview/audioMix'
import type { CaptionCue } from '../../preview/captions'
import type { PreviewLayer } from '../../preview/types'
import { findUnresolvedTokens } from '../../intelligence/textIntel'
import { detectScript, isRtl, languageName } from '../../captions/scripts'
import { checkTranslation, pairNote } from '../translation/quality'
import { buildTrackTimingPlan } from '../speech/trackTimingPlan'
import { refreshScript } from '../speech/refreshScript'
import { runSpeechQa, type QaAction, type QaCheck } from './speechQa'
import type { PaidReport } from './paidHosts'
import { heardChecks, expectedInScript, type ExpectedSpoken } from './transcriptDiff'
import { mappingProblems } from './batchQa'

/** What reading a file from this page told us. 'unknown' = the browser would not let this page look (another site, no permission). */
export interface AssetProbe { state: 'ok' | 'missing' | 'unknown'; seconds?: number; rms?: number; peak?: number; clippedFraction?: number }

export interface ProjectQaInput {
  fps: number
  durationInFrames: number
  layers: readonly PreviewLayer[]
  /** Other texts that appear in the video (brand headline, offer, CTA, the client form values). */
  texts?: Readonly<Record<string, string | null | undefined>>
  /** Pictures the brand supplies when a layer has none of its own. */
  brandImages?: Readonly<{ logoUrl?: string | null; productUrl?: string | null; serviceUrl?: string | null }>
  tracks: readonly AudioTrack[]
  /** Other files the video plays (video and picture clips on a timeline), by id and name. */
  media?: ReadonlyArray<{ id: string; label: string; url: string }>
  captions?: { enabled?: boolean; cues?: readonly CaptionCue[]; language?: string }
  /** Probe results by URL (images and audio). A URL without an entry has not been looked at yet. */
  assets?: Readonly<Record<string, AssetProbe>>
  recipient?: { name?: string; business?: string }
  /** What an independent recogniser heard, by track id. */
  heard?: Readonly<Record<string, string>>
  /** What the line must say besides the recipient's name and business: price, web address, call to action (see listenCheck.expectedFromFields). */
  expectedSpoken?: ExpectedSpoken
  /** False where this surface cannot run the "Listen and check" action, so no button is offered. */
  listenAvailable?: boolean
  /** True when the recogniser model is already in this browser (no download to ask for). */
  listenCached?: boolean
  translations?: ReadonlyArray<{ source: string; output: string; from: string; to: string }>
  paid?: PaidReport | null
  /** Whether the timing recogniser is already in this browser, and how big its download is. */
  timingCached?: boolean
  timingMB?: number
}

const IMAGE_KINDS = new Set(['logo', 'productImage', 'serviceImage'])
const norm = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[\p{M}\p{P}\p{S}\s]+/gu, '')
const sec = (n: number) => `${n.toFixed(2)} s`
const act = (a: QaAction): QaAction => a

export interface TrackWindowSec { id: string; startSec: number; endSec: number }
/** Where a voiceover plays, in seconds of the video: its set length, or else the end of its last spoken word. */
export function voiceWindow(t: AudioTrack): TrackWindowSec | null {
  const len = t.length ?? (t.speech?.words.length ? t.speech.words[t.speech.words.length - 1].endSec : undefined)
  if (len === undefined || !Number.isFinite(len)) return null
  return { id: t.id, startSec: t.start, endSec: t.start + Math.max(0, len) }
}

export function overlappingVoiceovers(tracks: readonly AudioTrack[]): Array<{ first: TrackWindowSec; second: TrackWindowSec; overlapSec: number }> {
  const w = tracks.filter((t) => t.kind === 'voiceover' && !t.muted).map(voiceWindow).filter((x): x is TrackWindowSec => !!x).sort((a, b) => a.startSec - b.startSec)
  const out: Array<{ first: TrackWindowSec; second: TrackWindowSec; overlapSec: number }> = []
  for (let i = 0; i < w.length; i++) for (let j = i + 1; j < w.length; j++) {
    const o = Math.min(w[i].endSec, w[j].endSec) - Math.max(w[i].startSec, w[j].startSec)
    if (o > 0.05) out.push({ first: w[i], second: w[j], overlapSec: o })
  }
  return out
}

/** The paid-request detector as a row of the quality list (every surface that shows the list shows this row). */
export function paidCheck(paid: PaidReport | null | undefined): QaCheck {
  if (!paid) return { id: 'paid', label: 'No paid AI used', status: 'not-checked', detail: 'The session\'s network use was not recorded.' }
  if (paid.calls.length) return { id: 'paid', label: 'No paid AI used', status: 'warn', detail: `This session contacted ${paid.calls.map((c) => `${c.service} (${c.count} request${c.count === 1 ? '' : 's'})`).join(', ')}. That is expected only if you chose a paid voice or AI generation.`, fix: 'Use the free local voice, timing and translation to avoid charges.' }
  if (!paid.complete) return { id: 'paid', label: 'No paid AI used', status: 'not-checked', detail: `${paid.inspected} requests were inspected, but the browser had already dropped older ones, so a paid call earlier in the session cannot be ruled out.` }
  return { id: 'paid', label: 'No paid AI used', status: 'pass', detail: `${paid.inspected} requests this session; none to a paid AI service.` }
}

export function runProjectQa(i: ProjectQaInput): QaCheck[] {
  const out: QaCheck[] = []
  const add = (c: QaCheck) => out.push(c)
  const fps = Math.max(1, i.fps)
  const videoSec = i.durationInFrames / fps
  const voiced = i.tracks.filter((t) => t.kind === 'voiceover' && t.speech)
  const voiceovers = i.tracks.filter((t) => t.kind === 'voiceover')
  const nameOf = (t: AudioTrack) => (voiceovers.length > 1 ? `Voiceover ${voiceovers.indexOf(t) + 1}` : 'Voiceover')
  const visibleLayers = i.layers.filter((l) => l.visible)

  // ── 1. raw {{tokens}} in anything that reaches the video ───────────────────────────────────────────────────────────────
  const places: Array<{ where: string; text: string; op: 'openOverlay' | 'openAudio' }> = [
    ...visibleLayers.filter((l) => l.text).map((l) => ({ where: (l as { label?: string }).label ?? `the ${l.kind} text`, text: l.text as string, op: 'openOverlay' as const })),
    ...Object.entries(i.texts ?? {}).filter(([, v]) => typeof v === 'string' && v).map(([k, v]) => ({ where: `"${k}"`, text: v as string, op: 'openOverlay' as const })),
    ...voiced.map((t) => ({ where: `${nameOf(t).toLowerCase()} script`, text: t.speech!.script, op: 'openAudio' as const })),
    ...(i.captions?.enabled !== false ? (i.captions?.cues ?? []).map((c) => ({ where: 'a caption', text: c.text, op: 'openAudio' as const })) : []),
  ]
  const raw = places.map((p) => ({ ...p, tokens: findUnresolvedTokens(p.text) })).filter((p) => p.tokens.length)
  add(raw.length
    ? { id: 'tokens', label: 'Personalization filled in', status: 'fail', hard: true, detail: `Unresolved ${[...new Set(raw.flatMap((r) => r.tokens))].join(', ')} in ${[...new Set(raw.map((r) => r.where))].join(', ')}.`, fix: 'Fill in these values for the recipient, or replace them with a fallback line. The video cannot be rendered with a raw placeholder.', action: act({ kind: 'fix', op: raw[0].op, label: 'Fix the text' }) }
    : { id: 'tokens', label: 'Personalization filled in', status: 'pass', detail: `No {{tokens}} in ${places.length} text${places.length === 1 ? '' : 's'} (overlays, scripts, captions).` })

  // ── 2. recipient / business name in the resolved text ──────────────────────────────────────────────────────────────────
  const resolved = places.map((p) => p.text)
  const wantName = i.recipient?.name?.trim(), wantBiz = i.recipient?.business?.trim()
  if (!wantName && !wantBiz) add({ id: 'recipient', label: 'Recipient named correctly', status: 'not-checked', detail: 'No recipient or business name was given, so the video text could not be compared with it.' })
  else {
    const has = (v: string) => resolved.some((t) => norm(t).includes(norm(v)))
    if (wantBiz) add(has(wantBiz) ? { id: 'recipientBusiness', label: 'Business name appears', status: 'pass', detail: `"${wantBiz}" is in the video text or speech.` } : { id: 'recipientBusiness', label: 'Business name appears', status: 'warn', detail: `"${wantBiz}" is not in any overlay, script or caption.`, fix: 'Add it to a text layer or the spoken line.', action: act({ kind: 'open', op: 'openOverlay', label: 'Open overlay text' }) })
    if (wantName) add(has(wantName) ? { id: 'recipientName', label: 'Recipient name appears', status: 'pass', detail: `"${wantName}" is in the video text or speech.` } : { id: 'recipientName', label: 'Recipient name appears', status: 'review', detail: `"${wantName}" is not in any overlay, script or caption. That is fine only if this video does not greet by name.`, action: act({ kind: 'open', op: 'openOverlay', label: 'Open overlay text' }) })
  }

  // ── 2b. the details this video is meant to carry are really in it, and the name and business fields hold a name and a business ──────────
  // The client form's own values are not counted as "in the video": only what an overlay, the script or a caption actually shows or says.
  if (wantName || wantBiz) {
    const mp = mappingProblems(wantName, wantBiz)
    add(mp.length
      ? { id: 'recipientMapping', label: 'Recipient details matched correctly', status: 'warn', detail: mp.join(' '), fix: 'Check which value is in the name field and which is in the business field.', action: act({ kind: 'open', op: 'openOverlay', label: 'Open overlay text' }) }
      : { id: 'recipientMapping', label: 'Recipient details matched correctly', status: 'pass', detail: 'The name and business values read as a name and a business.' })
  }
  {
    const shown = places.filter((p) => !p.where.startsWith('"form.')).map((p) => norm(p.text))
    const wants: Array<[string, string | undefined]> = [['name', wantName], ['business', wantBiz], ['offer', i.expectedSpoken?.offer], ['call to action', i.expectedSpoken?.cta], ['product', i.expectedSpoken?.product], ['service', i.expectedSpoken?.service]]
    const given = wants.filter(([, v]) => v && v.trim() && !/\{\{/.test(v)) as Array<[string, string]>
    if (given.length) {
      const absent = given.filter(([, v]) => !shown.some((t) => t.includes(norm(v))))
      add(absent.length
        ? { id: 'personalizedContent', label: 'Personalized content is in the video', status: 'warn', detail: `${absent.map(([k, v]) => `the ${k} "${v.slice(0, 40)}"`).join(', ')} ${absent.length === 1 ? 'is' : 'are'} in the project details but not in any overlay, script or caption.`, fix: 'Add it to a text layer or the spoken line, or clear the detail if this video does not use it.', action: act({ kind: 'open', op: 'openOverlay', label: 'Open overlay text' }) }
        : { id: 'personalizedContent', label: 'Personalized content is in the video', status: 'pass', detail: `${given.length} project detail${given.length === 1 ? '' : 's'} (${given.map(([k]) => k).join(', ')}) appear in an overlay, script or caption.` })
    }
  }

  // ── 3. pictures ────────────────────────────────────────────────────────────────────────────────────────────────────────
  const imageLayers = visibleLayers.filter((l) => IMAGE_KINDS.has(l.kind))
  const urlOf = (l: PreviewLayer) => l.imageUrl || (l.kind === 'logo' ? i.brandImages?.logoUrl : l.kind === 'productImage' ? i.brandImages?.productUrl : i.brandImages?.serviceUrl) || ''
  if (!imageLayers.length) add({ id: 'images', label: 'Pictures are present', status: 'pass', detail: 'No picture layers are shown in this video.' })
  else {
    const none = imageLayers.filter((l) => !urlOf(l))
    const gone = imageLayers.filter((l) => urlOf(l) && i.assets?.[urlOf(l)]?.state === 'missing')
    const unseen = imageLayers.filter((l) => urlOf(l) && (!i.assets?.[urlOf(l)] || i.assets[urlOf(l)].state === 'unknown'))
    if (gone.length) add({ id: 'images', label: 'Pictures are present', status: 'fail', hard: true, detail: `${gone.map((l) => l.kind).join(', ')} cannot be loaded (the file was removed or the link is broken).`, fix: 'Choose the picture again or hide the layer.', action: act({ kind: 'fix', op: 'hideLayers', label: 'Hide these layers', target: gone.map((l) => l.id).join(',') }) })
    else if (none.length) add({ id: 'images', label: 'Pictures are present', status: 'fail', detail: `${none.map((l) => l.kind).join(', ')} ${none.length === 1 ? 'is' : 'are'} shown but ${none.length === 1 ? 'has' : 'have'} no picture.`, fix: 'Choose a picture or hide the layer.', action: act({ kind: 'fix', op: 'hideLayers', label: 'Hide these layers', target: none.map((l) => l.id).join(',') }) })
    else if (unseen.length) add({ id: 'images', label: 'Pictures are present', status: 'not-checked', detail: `${unseen.length} picture${unseen.length === 1 ? '' : 's'} could not be looked at from this page${i.assets ? ' (they are on another site)' : ' yet'}.` })
    else add({ id: 'images', label: 'Pictures are present', status: 'pass', detail: `${imageLayers.length} picture${imageLayers.length === 1 ? '' : 's'} loaded.` })
  }

  // ── 3b. video and picture clips (timelines) ───────────────────────────────────────────────────────────────────────────
  if (i.media?.length) {
    const gone = i.media.filter((m) => !m.url || i.assets?.[m.url]?.state === 'missing')
    const unseen = i.media.filter((m) => m.url && (!i.assets?.[m.url] || i.assets[m.url].state === 'unknown'))
    add(gone.length
      ? { id: 'media', label: 'Video and picture files', status: 'fail', hard: true, detail: `${gone.map((m) => m.label).slice(0, 4).join(', ')}${gone.length > 4 ? ` and ${gone.length - 4} more` : ''} cannot be read (removed, moved or a broken link).`, fix: 'Relink the file or remove the clip.', action: act({ kind: 'fix', op: 'removeTrack', label: gone.length === 1 ? 'Remove the clip' : 'Remove the first clip', target: gone[0].id }) }
      : unseen.length ? { id: 'media', label: 'Video and picture files', status: 'not-checked', detail: `${unseen.length} file${unseen.length === 1 ? '' : 's'} could not be looked at from this page${i.assets ? ' (on another site)' : ' yet'}.` }
        : { id: 'media', label: 'Video and picture files', status: 'pass', detail: `${i.media.length} file${i.media.length === 1 ? '' : 's'} can be read.` })
  }

  // ── 4. audio files ─────────────────────────────────────────────────────────────────────────────────────────────────────
  for (const t of i.tracks) {
    const label = t.kind === 'voiceover' ? nameOf(t) : `Music "${t.name.slice(0, 24)}"`
    const probe = t.url ? i.assets?.[t.url] : undefined
    const regen = t.kind === 'voiceover' && t.speech
    const gone = !t.url || probe?.state === 'missing'
    if (gone) { add({ id: `file-${t.id}`, label: `${label}: file present`, status: 'fail', hard: true, detail: !t.url ? 'The track has no audio file.' : 'The audio file was removed or can no longer be read.', fix: regen ? 'Speak the line again, or remove the track.' : 'Add the audio again, or remove the track.', action: regen ? act({ kind: 'regenerate', op: 'speakAgain', label: 'Speak it again', target: t.id }) : act({ kind: 'fix', op: 'removeTrack', label: 'Remove the track', target: t.id }) }); continue }
    if (!probe) { add({ id: `file-${t.id}`, label: `${label}: file present`, status: 'not-checked', detail: 'The audio file has not been read yet.' }); continue }
    if (probe.state === 'unknown') { add({ id: `file-${t.id}`, label: `${label}: file present`, status: 'not-checked', detail: 'The file is on another site, so this page cannot read it to check its level.' }); continue }
    if (probe.rms !== undefined) {
      const muted = t.muted || t.volume <= 0
      if (probe.rms < 0.005) add({ id: `silent-${t.id}`, label: `${label}: not silent`, status: muted ? 'warn' : 'fail', detail: `The audio is silent (level ${probe.rms.toFixed(4)}).`, fix: regen ? 'Speak the line again or pick another voice.' : 'Replace the file.', action: regen ? act({ kind: 'regenerate', op: 'speakAgain', label: 'Speak it again', target: t.id }) : act({ kind: 'fix', op: 'removeTrack', label: 'Remove the track', target: t.id }) })
      else if ((probe.clippedFraction ?? 0) > 0.001 && (probe.peak ?? 1) * Math.min(1, t.volume) >= 0.98) add({ id: `clip-${t.id}`, label: `${label}: not clipped`, status: 'warn', detail: `${((probe.clippedFraction ?? 0) * 100).toFixed(2)}% of the samples are at full scale.`, fix: 'Lower its volume.', action: act({ kind: 'fix', op: 'lowerVolume', label: 'Lower the volume', target: t.id }) })
      else add({ id: `silent-${t.id}`, label: `${label}: not silent`, status: 'pass', detail: `Level ${probe.rms.toFixed(3)} (RMS), peak ${(probe.peak ?? 0).toFixed(2)}.` })
    }
    if (probe.seconds !== undefined && t.length !== undefined && t.length > probe.seconds - t.trimStart + 0.25) add({ id: `length-${t.id}`, label: `${label}: length`, status: 'warn', detail: `It is set to play ${sec(t.length)} but the file only has ${sec(Math.max(0, probe.seconds - t.trimStart))} after the skipped part.`, fix: 'Set the length to what the file has.', action: act({ kind: 'fix', op: 'fitLength', label: 'Use the file length', target: t.id }) })
  }

  // ── 5. voiceover windows against the video, and against each other ─────────────────────────────────────────────────────
  for (const t of voiceovers) {
    const w = voiceWindow(t)
    if (t.start >= videoSec - 0.05) add({ id: `window-${t.id}`, label: `${nameOf(t)}: inside the video`, status: 'fail', detail: `It starts at ${sec(t.start)} but the video is only ${sec(videoSec)} long, so it is never heard.`, fix: 'Move it earlier.', action: act({ kind: 'fix', op: 'moveToStart', label: 'Move it to the start', target: t.id }) })
    else if (w && w.endSec > videoSec + 0.05) add({ id: `window-${t.id}`, label: `${nameOf(t)}: inside the video`, status: 'fail', detail: `It runs to ${sec(w.endSec)} but the video ends at ${sec(videoSec)}.`, fix: 'Let the video run longer, or shorten the line.', action: act({ kind: 'fix', op: 'extendVideo', label: `Extend the video to ${sec(w.endSec + 0.2)}`, target: t.id }) })
  }
  const clashes = overlappingVoiceovers(i.tracks)
  const idx = (id: string) => voiceovers.findIndex((t) => t.id === id) + 1
  add(clashes.length
    ? { id: 'overlap', label: 'No overlapping narration', status: 'warn', detail: clashes.map((c) => `Voiceover ${idx(c.first.id)} and ${idx(c.second.id)} overlap by ${sec(c.overlapSec)}`).join('; ') + '.', fix: 'Play them one after the other.', action: act({ kind: 'fix', op: 'moveAfter', label: 'Play them one after the other', target: `${clashes[0].first.id},${clashes[0].second.id}` }) }
    : { id: 'overlap', label: 'No overlapping narration', status: 'pass', detail: voiceovers.length > 1 ? 'No two voiceovers play at the same time.' : 'Fewer than two voiceovers.' })

  // ── 6. captions: inside the video ──────────────────────────────────────────────────────────────────────────────────────
  const cues = i.captions?.enabled === false ? [] : (i.captions?.cues ?? [])
  if (cues.length) {
    const outside = cues.filter((c) => c.end > videoSec + 0.01 || c.start < -0.01)
    add(outside.length
      ? { id: 'captionBounds', label: 'Captions inside the video', status: 'fail', detail: `${outside.length} caption${outside.length === 1 ? '' : 's'} run past the end of the video.`, fix: 'Cut the captions to the video, or let the video run longer.', action: act({ kind: 'fix', op: 'trimCaptions', label: 'Cut captions to the video' }) }
      : { id: 'captionBounds', label: 'Captions inside the video', status: 'pass', detail: `${cues.length} captions end by ${sec(Math.max(...cues.map((c) => c.end)))} of ${sec(videoSec)}.` })
  }

  // ── 7. per spoken line: timing, fit, caption text, captions and layers in step with the speech ─────────────────────────
  for (const t of voiced) {
    const sp = t.speech!
    const heard = i.heard?.[t.id]
    // a detail the line says has changed since the line was made: the line is out of date until it is spoken again
    const refreshed = refreshScript(sp.script, sp.values, i.expectedSpoken)
    if (refreshed.changes.length) {
      add({ id: `stale-${t.id}`, label: `${nameOf(t)}: says the current details`, status: 'warn',
        detail: `Changed since this line was made: ${refreshed.changes.map((c) => `“${c.from}” is now “${c.to}”`).join('; ')}. The voice still says the old ${refreshed.changes.length === 1 ? 'one' : 'ones'}.`,
        fix: 'Open Smart Speech with the line updated, then press Preview and Add.',
        action: act({ kind: 'regenerate', op: 'speakAgain', label: 'Update the spoken line', target: t.id }) })
    } else if (sp.values && Object.keys(sp.values).length) {
      add({ id: `stale-${t.id}`, label: `${nameOf(t)}: says the current details`, status: 'pass', detail: 'The name, business, price, address, offer and call to action in this line match the project.' })
    }
    const per = runSpeechQa({
      script: sp.script, timing: sp, startSec: t.start, sceneSec: videoSec, captions: cues.length ? cues : undefined, videoSec,
    }).filter((c) => !['tokens', 'silent', 'clip', 'overlap', 'captionBounds'].includes(c.id) && !c.id.startsWith('say-'))
    if (heard !== undefined) {
      const want = expectedInScript(sp.script, { name: i.recipient?.name, business: i.recipient?.business, ...i.expectedSpoken })
      for (const c of heardChecks({ script: sp.script, heard, language: sp.language, expected: want, label: nameOf(t), idSuffix: t.id, target: t.id })) add(c)
    } else if (i.listenAvailable !== false && t.url) {
      add({ id: `listen-${t.id}`, label: `${nameOf(t)}: heard by an independent listener`, status: 'not-checked', detail: 'Nobody has listened to this audio yet, so the spoken name, business, price, web address and call to action are not confirmed.', fix: 'Listen and compare with the script.',
        action: act({ kind: 'verify', op: 'listenCheck', label: i.listenCached ? 'Listen and check' : `Listen and check (downloads Whisper, ${i.timingMB ?? 80} MB)`, target: t.id, ...(i.listenCached ? {} : { sizeMB: i.timingMB ?? 80 }) }) })
    }
    for (const c of per) {
      const withAction: QaCheck = { ...c, label: `${nameOf(t)}: ${c.label}` }
      if (c.id === 'timing' && c.status === 'review') {
        withAction.action = act({ kind: 'verify', op: 'verifyTiming', label: i.timingCached ? 'Verify timing' : `Verify timing (downloads Whisper, ${i.timingMB ?? 80} MB)`, target: t.id, ...(i.timingCached ? {} : { sizeMB: i.timingMB ?? 80 }) })
      } else if (c.id === 'timing' && c.status === 'warn') withAction.action = act({ kind: 'open', op: 'openAudio', label: 'Open audio mix', target: t.id })
      else if (c.id === 'overflow' && c.status === 'fail') withAction.action = act({ kind: 'fix', op: 'extendVideo', label: 'Extend the video', target: t.id })
      else if (c.id === 'captionText' && c.status === 'warn') withAction.action = act({ kind: 'regenerate', op: 'retimeCaptions', label: 'Make captions from the speech', target: t.id })
      else if (c.id.startsWith('say-') && c.status !== 'pass') withAction.action = act({ kind: 'regenerate', op: 'speakAgain', label: 'Open Smart Speech', target: t.id })
      add(withAction)
    }
    // audio-video drift: measured timing says where the words are; the captions and on-screen items must be there too
    if (sp.verified && sp.source !== 'estimated' && sp.words.length) {
      const first = t.start + sp.words[0].startSec, last = t.start + sp.words[sp.words.length - 1].endSec
      if (cues.length) {
        const near = cues.filter((c) => c.end > first - 0.5 && c.start < last + 0.5)
        if (!near.length) add({ id: `drift-${t.id}`, label: `${nameOf(t)}: captions follow the speech`, status: 'warn', detail: `The speech is heard from ${sec(first)} to ${sec(last)} but no caption is shown then.`, fix: 'Make the captions from the speech.', action: act({ kind: 'fix', op: 'retimeCaptions', label: 'Make captions from the speech', target: t.id }) })
        else {
          const d0 = near[0].start - first, d1 = near[near.length - 1].end - last
          const off = Math.max(Math.abs(d0), Math.abs(d1))
          add(off > 0.4 ? { id: `drift-${t.id}`, label: `${nameOf(t)}: captions follow the speech`, status: 'warn', detail: `Captions start ${d0 >= 0 ? '+' : ''}${d0.toFixed(2)} s and end ${d1 >= 0 ? '+' : ''}${d1.toFixed(2)} s from the spoken words (${sp.source} timing).`, fix: 'Make the captions from the speech.', action: act({ kind: 'fix', op: 'retimeCaptions', label: 'Make captions from the speech', target: t.id }) } : { id: `drift-${t.id}`, label: `${nameOf(t)}: captions follow the speech`, status: 'pass', detail: `Within ${off.toFixed(2)} s of the spoken words (${sp.source} timing).` })
        }
      }
      const brand = (kind: string) => visibleLayers.find((l) => l.kind === kind)?.text
      const plan = buildTrackTimingPlan({ info: sp, layers: i.layers, brand: { businessName: brand('businessName') ?? i.recipient?.business?.trim() ?? undefined, headline: brand('headline'), offer: brand('offer'), cta: brand('cta') }, startSec: t.start, fps, videoSec, trackId: t.id }).visual
      const late = plan.patches.filter((p) => { const l = i.layers.find((x) => x.id === p.layerId); return l && Math.abs(l.startFrame + (l.animationDelay || 0) - p.startFrame) / fps > 0.3 })
      if (plan.patches.length) add(late.length ? { id: `cues-${t.id}`, label: `${nameOf(t)}: on-screen items appear when spoken`, status: 'warn', detail: `${late.length} of ${plan.patches.length} items appear more than 0.3 s away from their words.`, fix: 'Re-sync them to the speech.', action: act({ kind: 'fix', op: 'resyncLayers', label: 'Sync items to the speech', target: t.id }) } : { id: `cues-${t.id}`, label: `${nameOf(t)}: on-screen items appear when spoken`, status: 'pass', detail: `${plan.patches.length} items are within 0.3 s of their words.` })
    }
  }

  // ── 8. language, right-to-left, translation quality ───────────────────────────────────────────────────────────────────
  for (const t of voiced) {
    const sp = t.speech!
    const src = i.translations?.find((x) => x.output === sp.script)?.source ?? sp.script
    const q = checkTranslation(src, sp.script, sp.language)
    add(q.ok ? { id: `lang-${t.id}`, label: `${nameOf(t)}: written in ${languageName(sp.language)}`, status: 'pass', detail: `The script uses the writing system of ${languageName(sp.language)}.` } : { id: `lang-${t.id}`, label: `${nameOf(t)}: written in ${languageName(sp.language)}`, status: 'warn', detail: q.problems.join(' '), fix: `Translate it again, or have someone who speaks ${languageName(sp.language)} read it.`, action: act({ kind: 'regenerate', op: 'speakAgain', label: 'Open Smart Speech', target: t.id }) })
  }
  for (const tr of i.translations ?? []) {
    const q = checkTranslation(tr.source, tr.output, tr.to)
    const note = pairNote(tr.from, tr.to)
    if (!q.ok) add({ id: `translation-${tr.to}`, label: `Translation to ${languageName(tr.to)}`, status: 'warn', detail: q.problems.join(' '), fix: 'Translate it again or edit it by hand.' })
    else if (note) add({ id: `translation-${tr.to}`, label: `Translation to ${languageName(tr.to)}`, status: 'review', detail: note })
    else add({ id: `translation-${tr.to}`, label: `Translation to ${languageName(tr.to)}`, status: 'pass', detail: 'No repeated words, wrong writing system or stray punctuation found.' })
  }
  const langs = [...new Set([...voiced.map((t) => t.speech!.language), ...(i.captions?.language ? [i.captions.language] : [])])]
  const rtlLangs = langs.filter((l) => isRtl(l))
  const layerRtl = visibleLayers.filter((l) => l.text && ['arabic', 'hebrew'].includes(detectScript(l.text)))
  if (rtlLangs.length || layerRtl.length) {
    add({ id: 'rtl', label: 'Right-to-left text', status: 'review', detail: `${rtlLangs.length ? `${rtlLangs.map(languageName).join(', ')} is written right to left. Captions are drawn right to left. ` : ''}${layerRtl.length ? `${layerRtl.length} overlay text${layerRtl.length === 1 ? ' is' : 's are'} right to left. ` : ''}Look at the preview to confirm that punctuation, mixed English names and the layout read correctly.`.trim() })
  }
  const spokenScript = voiced.map((t) => detectScript(t.speech!.script))
  const overlayScripts = visibleLayers.filter((l) => l.text && l.kind !== 'logo').map((l) => detectScript(l.text as string))
  if (spokenScript.length && overlayScripts.length) {
    const dominant = spokenScript[0]
    const off = overlayScripts.filter((s) => s !== dominant).length
    if (off) add({ id: 'languageMix', label: 'Overlay and speech language', status: 'review', detail: `The speech is written in ${dominant} script but ${off} overlay text${off === 1 ? ' is' : 's are'} in another. That is correct only if you meant to mix languages (a brand name is normal).` })
  }

  add(paidCheck(i.paid))
  return out
}

/** Failed checks the person cannot override, and the ones they can after reading them. */
export function renderBlockers(checks: readonly QaCheck[]): { hard: QaCheck[]; soft: QaCheck[] } {
  const bad = checks.filter((c) => c.status === 'fail' || c.status === 'warn')
  return { hard: bad.filter((c) => c.hard), soft: bad.filter((c) => !c.hard) }
}
