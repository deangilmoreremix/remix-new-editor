import { discoveredVariables } from '../profileSuggestions'
import { useCallback, useMemo, useRef, useState } from 'react'
import { DEFAULT_CAPTION_STYLE } from '../preview/captions'
import { useDemoPersonalize } from '../DemoPersonalizeProvider'
import { profileFromClient } from '../registry/variableRegistry'
import { MAX_AUDIO_TRACKS, type SpeechTrackInfo } from '../preview/audioMix'
import { buildTrackTimingPlan, publishTrackPlan } from '../localAI/speech/trackTimingPlan'
import { placeNarration } from '../localAI/alignment/timingAdjust'
import { planVisualSync, speechCaptionCues } from '../localAI/speech/applySpeech'
import { itemPatchesFor, planSpokenCues } from '../localAI/speech/spokenCues'
import { narrationForScenes } from '../localAI/analysis/sceneScript'
import { makeSceneRewriter } from '../localAI/analysis/narrationLlmRun'
import { currentSceneBounds, currentVideoIndex, sceneLabel } from '../localAI/analysis/videoIndexBridge'
import { isModelCached, modelInfo, scoreImagesAgainstText } from '../localAI/engine'
import { loadFrameFromUrl, rankByMeaning, type MeaningItem } from '../localAI/alignment/semanticAssets'
import { factsFromProfile } from '../scraplingFacts'
import { buildPreviewInput } from './buildPreviewInput'
import { openSpokenPanel, personalizeWordsAvailable, requestWordEditor, spokenPanelAvailable } from './spokenWordsBridge'
import { readSpeechSelection } from './speechSelection'
import { useExpectedSpoken } from './useProjectQa'
import { expectedInScript } from '../localAI/qa/transcriptDiff'
// The same Smart Speech window the Timeline Editor uses (plain-DOM modal, styled by timeline-addons.css).
// @ts-ignore -- untyped JS modules
import { openSmartSpeechModal } from '../../../../../lib/editor/agent/smartSpeechModal.js'
// @ts-ignore
import { generateAudio, probeDuration } from '../../../../../lib/editor/agent/audioGen.js'
// @ts-ignore
import { apiKeyManager } from '../../../../../lib/apiKeyManager.js'
// @ts-ignore
import { TOKEN_DEFS, canonicalTokenKey, resolveTokensInText } from '../../../../../components/personalize/tokenSchema.js'
// @ts-ignore -- untyped JS module
import { resolveSpeechTarget } from '../../../../../lib/editor/agent/speechTarget.js'
// @ts-ignore -- untyped JS module
import { planVideoEndOverrun } from '../../../../../lib/editor/agent/speechFit.js'
import '../../../../../../styles/timeline-addons.css'

/** The business currently being personalized acts as the one "contact" Smart Speech voices the line for. */
export const CURRENT_BUSINESS_ID = 'current_business'

export interface SpeechTiming { source: SpeechTrackInfo['source']; verified: boolean; confidence: number; words: SpeechTrackInfo['words'] }
export interface SpeechRequest { provider: string; text: string; voice: string; speed: number }

/**
 * Opens Smart Speech for THIS business and adds what is voiced to the audio mix as a voiceover (the free local voice first; MiniMax and
 * OpenAI voices stay one explicit click away, and nothing falls back from local to a paid voice). `initialText` pre-fills the line, so a
 * script written elsewhere (the free content panel) can be spoken without retyping it. One implementation: the Spoken personalization
 * panel and the script generator both use it.
 */
/** Where a voiceover stops: its own length, else its file's length, else the end of its last spoken word (a line that fits as is has no length set). */
function voiceEndSec(t: { start: number; length?: number; fileDuration?: number; speech?: { words: Array<{ endSec: number }> } }): number {
  if (t.length !== undefined) return t.start + t.length
  if (t.fileDuration !== undefined) return t.start + t.fileDuration
  const w = t.speech?.words
  return w?.length ? t.start + w[w.length - 1].endSec + 0.25 : t.start
}

/** The picture-and-text model (CLIP) is only downloaded after a yes; without it, pictures are compared by their names. */
async function allowPictureModel(): Promise<boolean> {
  if (await isModelCached('clip').catch(() => false)) return true
  const info = await modelInfo('clip').catch(() => null)
  return !!globalThis.confirm?.(`To match pictures to the sentence by what they show, a picture-and-text model (${info?.label ?? 'CLIP'}, about ${info?.sizeMB ?? 90} MB) is downloaded once to this browser. The pictures stay on this device. Download it now? If not, pictures are compared by their names.`)
}

export function useSpokenLine() {
  const demo = useDemoPersonalize()
  const { clientForm = {}, discoveredProfile = null, discoveredAssets = [], addAudioTrack, removeAudioTrack, previewSettings, previewVideo, updatePreviewComposition, updatePreviewLayer } = demo
  const demoRef = useRef(demo)
  demoRef.current = demo
  const expectedNow = useExpectedSpoken()
  const expectedRef = useRef(expectedNow)
  expectedRef.current = expectedNow
  const [status, setStatus] = useState<string | null>(null)
  const profile = useMemo(() => profileFromClient(clientForm as never, discoveredVariables(discoveredProfile, clientForm as never)), [clientForm, discoveredProfile])
  const businessName = String((clientForm as { businessName?: string }).businessName ?? '').trim()
  // the window outlives a render: read the project's current state when it asks, not the state of the render that opened it
  const live = useRef({ previewSettings, updatePreviewComposition, updatePreviewLayer })
  live.current = { previewSettings, updatePreviewComposition, updatePreviewLayer }

  const openSpeech = useCallback((initialText?: string, opts: { replaceTrackId?: string } = {}) => {
    setStatus(null)
    // a line that replaces an earlier voiceover (the quality check's "Update the spoken line"): that track is not in the way, and it goes once the new one is added
    const replaceId = opts.replaceTrackId
    let confirmedSave = false // one question per window, not one per line when several lines are added
    const typed = () => {
      const c = demoRef.current.clientForm as { businessName?: string; location?: string; website?: string; phone?: string }
      return { businessName: c.businessName, location: c.location, website: c.website, phone: c.phone }
    }
    openSmartSpeechModal({
      // From the video: the analysis the person is looking at in the Analyze video panel (nothing is analysed by opening this window).
      ...(currentVideoIndex() ? { sceneLines: () => {
        const index = currentVideoIndex()
        const t = typed()
        const facts = { businessName: t.businessName, location: t.location, phone: t.phone, website: t.website }
        return index ? { scenes: narrationForScenes(index, facts), source: `the analysed video (${index.scenes.length} scenes)`, rewrite: makeSceneRewriter(index, facts) } : { scenes: [] }
      } } : {}),
      // From the website: what the Scrapling profile found, never approved until the person ticks it.
      ...(demoRef.current.discoveredProfile ? { profileFacts: () => ({ facts: factsFromProfile(demoRef.current.discoveredProfile, demoRef.current.discoveredAssets ?? []), typed: typed() }) } : {}),
      // the studio's existing website screenshot service (one capture of the home page); the picture is only used once the person ticks it
      siteShot: async (website: string) => {
        const res = await fetch('/api/outreach/site-shot', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url: website }), credentials: 'same-origin' })
        const data = await res.json().catch(() => ({})) as { imageUrl?: string; error?: string; message?: string }
        if (!res.ok) throw new Error(data.error || data.message || `The screenshot could not be taken (HTTP ${res.status}).`)
        return { imageUrl: data.imageUrl, pageUrl: /^https?:/i.test(website) ? website : `https://${website}` }
      },
      // Meaning, not exact words: which website picture fits a sentence, and which scene of the analysed video fits a line. CLIP (on this device,
      // downloaded once after a yes) when the pictures can be read; otherwise what each is called. The result says which method it used.
      rankPictures: async (line: string, items: MeaningItem[]) => rankByMeaning(line, items, { pictures: await allowPictureModel(), deps: { loadFrame: loadFrameFromUrl, score: (frames, text) => scoreImagesAgainstText(frames, text) } }),
      ...(currentVideoIndex() ? { recommendFootage: async (line: string) => {
        const index = currentVideoIndex()
        if (!index) return { method: 'none', rows: [], best: null, reason: 'Analyze the video first.', unreadable: [], scenes: [] }
        const label = (sc: (typeof index.scenes)[number]) => [sc.summary, sc.description, sc.narrationHint, ...(sc.labels ?? []).map((l) => l.label), ...(sc.onScreenText ?? []).map((t) => t.text), ...(['objects', 'products', 'services', 'activities'] as const).flatMap((g) => (sc.visual?.[g] ?? []).map((t) => t.label))].filter(Boolean).join(' ')
        const items: MeaningItem[] = index.scenes.map((sc, i) => ({ id: `scene-${i + 1}`, label: label(sc) || `Scene ${i + 1}`, ...(sc.thumbnailUrl ? { imageUrl: sc.thumbnailUrl } : {}) }))
        const r = await rankByMeaning(line, items, { pictures: items.some((i) => i.imageUrl) && await allowPictureModel(), deps: { loadFrame: loadFrameFromUrl, score: (frames, text) => scoreImagesAgainstText(frames, text) } })
        return { ...r, scenes: index.scenes.map((sc, i) => ({ id: `scene-${i + 1}`, number: i + 1, startSec: sc.startSec, endSec: sc.endSec })), source: `the analysed video (${index.scenes.length} scenes)` }
      } } : {}),
      transcribeSource: () => {
        try { const input = buildPreviewInput(demoRef.current as never); const url = input?.videoUrl && !input.isImageSource ? input.videoUrl : null; return url ? { url, name: demoRef.current.previewVideo?.title } : { reason: 'Choose a video first.' } } catch { return { reason: 'Choose a video first.' } }
      },
      setOriginalVolume: (v: number) => { demoRef.current.updatePreviewComposition({ videoVolume: Math.max(0, Math.min(1, v)) }) },
      persistAudio: async (blob: Blob) => URL.createObjectURL(blob),
      // the layers a website cue may use, and the video's frame rate / length: planBusinessCues only ever picks a layer that exists here
      cueLayers: () => { const ps = live.current.previewSettings; return { layers: ps.layers, fps: ps.fps > 0 ? ps.fps : 30, totalFrames: ps.durationInFrames } },
      addCues: (cues: Array<{ imageUrl?: string; alt?: string; kind: string; startSec: number; endSec: number; source?: string; planned?: boolean; layerId?: string; apply?: { imageUrl?: string; text?: string }; startFrame?: number; endFrame?: number }>) => {
        // The picture goes on the video's own product / service picture layer, at the spoken time. One picture per layer.
        const fpsNow = live.current.previewSettings.fps > 0 ? live.current.previewSettings.fps : 30
        const used = new Set<string>()
        const notes: string[] = []
        const placed: string[] = []
        for (const cue of cues) {
          if (cue.planned && cue.layerId && cue.apply) {
            placed.push(`${cue.kind} at ${cue.startSec.toFixed(2)} s`)
            // planBusinessCues already chose a real layer and a verified time: draw the fact's own picture or plain text there
            live.current.updatePreviewLayer(cue.layerId, { visible: true, startFrame: cue.startFrame ?? 0, animationDelay: 0, ...(cue.endFrame !== undefined ? { endFrame: cue.endFrame } : {}), ...(cue.apply.text ? { text: cue.apply.text } : { imageUrl: cue.apply.imageUrl }) })
            continue
          }
          const layerId = cue.kind === 'service' ? 'serviceImage' : 'productImage'
          const layer = live.current.previewSettings.layers.find((l) => l.kind === layerId)
          if (!layer || used.has(layerId)) { notes.push(`“${cue.alt ?? cue.kind}”: this video has one ${cue.kind} picture slot, so only the first ${cue.kind} picture is shown.`); continue }
          used.add(layerId)
          live.current.updatePreviewLayer(layer.id, { visible: true, imageUrl: cue.imageUrl ?? '', startFrame: Math.round(cue.startSec * fpsNow), animationDelay: 0, endFrame: Math.round(cue.endSec * fpsNow) })
        }
        // what the person is told: each picture or text and the second it appears (the same times the preview and the export use)
        if (placed.length) setStatus((prev) => `${prev ? `${prev} ` : ''}Website items now appear when spoken: ${placed.join(', ')}.`)
        return { note: notes.join(' ') }
      },
      ...(personalizeWordsAvailable() ? { personalizeWords: () => { requestWordEditor() } } : {}),
      ...(spokenPanelAvailable('dub') ? { openDub: () => { openSpokenPanel('dub'); return true } } : {}),
      ...(spokenPanelAvailable('batch') ? { openBatch: () => { openSpokenPanel('batch'); return true } } : {}),
      initialProvider: 'local', // free, in-browser voice first; paid voices are one explicit click away
      ...(initialText ? { initialText } : {}),
      hasKey: (provider: string) => {
        const key = provider === 'openai' ? apiKeyManager.getOpenAIKey?.() : apiKeyManager.getMuapiKey?.()
        return !!key && key !== 'dev'
      },
      listClips: () => [],
      // Where the line will land: the layer the person selected (its start-end), else the playhead (to the next voiceover or the end of the
      // video), else after the last voiceover. The window fits the line into this room (fitNarration) and shows the result before Add.
      getTarget: () => {
        const ps = live.current.previewSettings
        const fps = ps.fps > 0 ? ps.fps : 30
        const total = ps.durationInFrames / fps
        const voice = (ps.audioTracks ?? []).filter((t) => t.kind === 'voiceover' && voiceEndSec(t) > t.start && t.id !== replaceId)
        const replaced = replaceId ? (ps.audioTracks ?? []).find((t) => t.id === replaceId) : undefined
        const pick = readSpeechSelection()
        const layer = pick.layerId ? ps.layers.find((l) => l.id === pick.layerId && l.visible && l.kind !== 'endCard') : undefined
        const selection = layer && (layer.endFrame !== undefined || layer.startFrame > 0)
          ? { startSec: layer.startFrame / fps, endSec: (layer.endFrame ?? ps.durationInFrames) / fps, label: `layer ${layer.kind}` }
          : null
        return resolveSpeechTarget({
          videoSec: total, playheadSec: replaced ? replaced.start : pick.playheadFrame > 0 ? pick.playheadFrame / fps : null, selection,
          voiceovers: voice.map((t) => ({ startSec: t.start, endSec: voiceEndSec(t) })),
        })
      },
      // The resolved brand values: their phrases are never cut from the line, and each one's on-screen layer appears when it is spoken.
      getBrand: () => {
        const text = (kind: string) => live.current.previewSettings.layers.find((l) => l.kind === kind && l.visible)?.text
        return { businessName: businessName || text('businessName'), offer: text('offer'), cta: text('cta') }
      },
      // what could not be placed (and why) is told to the person next to what was placed
      afterAdd: ({ warnings }: { warnings: string[] }) => { if (warnings.length) setStatus((prev) => `${prev ? `${prev} ` : ''}Not placed: ${warnings.join(' ')}`) },
      cueControls: true,
      holdPicture: true,
      // Word timing needs a speech recogniser. It is only downloaded after a yes.
      confirmTimingDownload: ({ sizeMB, model, forced, license, purpose }: { sizeMB: number; model?: string; forced?: boolean; license?: string; purpose?: string }) => !!globalThis.confirm?.(purpose === 'listen' ? `To check what is actually spoken (wrong name, price, address, missing or repeated words), the speech recogniser ${model || 'Whisper base'} (about ${sizeMB} MB) is downloaded once to this browser. Download it? If not, nothing is checked and nothing is shown as passed.` : forced ? `To fit your script to the audio word by word, the alignment model ${model || ''} (about ${sizeMB} MB${license ? `, ${license}` : ''}) is downloaded once to this browser. The audio and text stay on this device. Download it? If not, the timing stays as it is.` : `To time the words exactly (so captions and on-screen text appear as they are spoken), the speech recogniser ${model || 'Whisper base'} (about ${sizeMB} MB) is downloaded once to this browser. Download it? If not, the timing stays estimated and nothing is moved automatically.`),
      listContacts: () => [{ id: CURRENT_BUSINESS_ID, name: businessName || 'This business', variables: profile.variables }],
      tokens: (TOKEN_DEFS as Array<{ key: string; label: string; kind?: string }>).filter((d) => d.kind !== 'image').map((d) => [d.key, d.label]),
      resolveTokens: (text: string) => resolveTokensInText(text, profile),
      canonicalToken: (name: string) => canonicalTokenKey(name) as string | null,
      async generate(request: SpeechRequest, opts?: { signal?: AbortSignal; onProgress?: (p: Record<string, unknown>) => void }) {
        const url: string = await generateAudio('tts', request, { signal: opts?.signal, onProgress: opts?.onProgress })
        return { url, duration: (await probeDuration(url)) || 3 }
      },
      async add({ url, tts, name, volume: levelWanted, fit, target: roomTarget, startSec: at, cueSec, fitSummary, review, timingWarnings, duration: measuredSec, fixedByChoice }: { volume?: number; duration?: number; fixedByChoice?: boolean; startSec?: number; target?: { startSec: number; source: string; locked?: boolean; stoppedByVoiceover?: boolean }; cueSec?: number; fitSummary?: string; review?: boolean; timingWarnings?: string[]; url: string; tts: { variants?: Record<string, { url: string }>; timing?: SpeechTiming; language?: string; fallback?: string; text?: string }; name: string; fit?: { rate: number; extendSec: number; trimStartSec?: number; lengthSec?: number; fits: boolean; steps: string[] } }) {
        // A personalized line was voiced for this business: that variant is the one to add, not the generic fallback.
        const chosen = tts?.variants?.[CURRENT_BUSINESS_ID]?.url ?? url
        const existing = live.current.previewSettings.audioTracks ?? []
        const separate = previewVideo?.audioUrl
        const needsSoundtrackTrack = !!separate && existing.length === 0
        if (existing.length - (replaceId && existing.some((t) => t.id === replaceId) ? 1 : 0) + (needsSoundtrackTrack ? 1 : 0) >= MAX_AUDIO_TRACKS) { setStatus(`The audio mix is full (${MAX_AUDIO_TRACKS} tracks). Remove one in the Audio mix first.`); return }
        if (!confirmedSave && !globalThis.confirm?.('Adding this speech to the video saves a copy of the audio to this project\'s storage. Continue?')) { setStatus('Not added: the speech was kept in this browser only.'); return }
        confirmedSave = true
        try {
          // a Recast's own soundtrack lives outside the audio mix and stops playing once any mix track exists, so bring it into the mix first
          if (needsSoundtrackTrack && separate) {
            let own: Blob
            try { own = await (await fetch(separate)).blob() } catch { setStatus('Could not read the video\'s own soundtrack, so the speech was not added (it would have silenced it).'); return }
            await addAudioTrack(new File([own], 'Video soundtrack', { type: own.type || 'audio/mpeg' }), 'music')
          }
          const blob = await (await fetch(chosen)).blob()
          const target = live.current.previewSettings
          const fps = target.fps > 0 ? target.fps : 30
          // the line starts where the room starts (selection, playhead, or after the last voiceover)
          const wanted = Number.isFinite(at) ? Math.max(0, at as number) : tts?.variants ? 0 : Math.max(0, roomTarget?.startSec ?? (existing.filter((t) => t.kind === 'voiceover' && voiceEndSec(t) > t.start).reduce((end, t) => Math.max(end, voiceEndSec(t)), 0)))
          // automatic placement: where the line was asked to start, unless that would talk over a voiceover that is already there; then the first free place
          const lineSecForPlacing = Number.isFinite(measuredSec) && (measuredSec as number) > 0 ? (measuredSec as number) : fit?.lengthSec ?? 0
          const windowsNow = existing.filter((t) => t.kind === 'voiceover' && !t.muted && voiceEndSec(t) > t.start && t.id !== replaceId).map((t) => ({ startSec: t.start, endSec: voiceEndSec(t) }))
          const placed = lineSecForPlacing > 0 && windowsNow.length ? placeNarration({ speechSec: lineSecForPlacing, videoSec: target.durationInFrames / fps, windows: windowsNow, preferredStartSec: wanted }) : null
          const startSec = placed && windowsNow.some((w) => w.startSec < wanted + lineSecForPlacing - 0.01 && w.endSec > wanted + 0.01) ? placed.startSec : wanted
          const timing = tts?.variants?.[CURRENT_BUSINESS_ID] ? undefined : tts?.timing // a per-business variant was spoken from other words than the fallback line
          const speech: SpeechTrackInfo | undefined = timing && timing.words?.length
            ? { language: tts.language || 'en', script: String(tts.fallback || tts.text || ''), source: timing.source, verified: !!timing.verified, confidence: timing.confidence, words: timing.words, values: expectedInScript(String(tts.fallback || tts.text || ''), expectedRef.current), ...(fit ? { fit: { rate: fit.rate, extendSec: fit.extendSec } } : {}) }
            : undefined
          // the file name becomes a storage object name and shows in network logs, so it never carries the script; the track keeps its readable name
          await addAudioTrack(new File([blob], `Speech.${/wav/.test(blob.type) ? 'wav' : /ogg/.test(blob.type) ? 'ogg' : 'mp3'}`, { type: blob.type || 'audio/mpeg' }), 'voiceover', {
            ...(name.trim() ? { name: name.slice(0, 60) } : {}),
            ...(Number.isFinite(levelWanted) && (levelWanted as number) < 1 ? { volume: Math.max(0, levelWanted as number) } : {}),
            start: startSec,
            ...(fit?.trimStartSec ? { trimStart: fit.trimStartSec } : {}),
            ...(fit?.lengthSec ? { length: fit.lengthSec } : {}),
            ...(speech ? { speech } : {}),
          })
          const notes: string[] = ['Added to the audio mix as a voiceover.']
          // the earlier voiceover this line replaces goes now that the new one is in the mix (its sentences that changed are the ones that were rewritten)
          if (replaceId && live.current.previewSettings.audioTracks?.some((t) => t.id === replaceId)) { removeAudioTrack?.(replaceId); notes.push('The earlier voiceover it replaces was removed from the audio mix.') }
          if (startSec !== wanted && placed) notes.push(`It was placed at ${startSec.toFixed(2)} s instead of ${wanted.toFixed(2)} s so it does not talk over the voiceover that is already there. ${placed.reason}`)
          if (fit?.extendSec) {
            const hold = (fit as { hold?: 'freeze' | 'loop' }).hold
            // the picture is held (or played again) from where it used to end; a later line keeps the first point
            const was = target.videoHold
            live.current.updatePreviewComposition({
              durationInFrames: target.durationInFrames + Math.ceil(fit.extendSec * fps),
              ...(hold ? { videoHold: { kind: hold, fromSec: was?.fromSec ?? target.durationInFrames / fps } } : {}),
            })
            notes.push(hold === 'freeze' ? `The last frame was held for ${fit.extendSec.toFixed(1)} s.` : hold === 'loop' ? `The video plays again from the start for ${fit.extendSec.toFixed(1)} s.` : `The video was extended by ${fit.extendSec.toFixed(1)} s.`)
          }
          // The export stops the audio where the video ends. The generated file's MEASURED length decides how long the video must be: when the line
          // ends after the end of the video (after any extension above) the video grows by exactly that, unless the person fixed the length, in which
          // case they are told, plainly, what would be cut off and how to avoid it (never a silent truncation of the last words, the offer or the call to action).
          let grown = false
          {
            const videoSec = (target.durationInFrames + (fit?.extendSec ? Math.ceil(fit.extendSec * fps) : 0)) / fps
            const lineSec = Number.isFinite(measuredSec) && (measuredSec as number) > 0 ? (measuredSec as number) : await probeDuration(chosen).catch(() => 0)
            const over = planVideoEndOverrun({ startSec, audioSec: lineSec, videoSec, fps, locked: !!roomTarget?.locked || !!fixedByChoice })
            if (over.extendFrames > 0) {
              live.current.updatePreviewComposition({ durationInFrames: Math.round(videoSec * fps) + over.extendFrames })
              notes.push(`The video was made ${over.extendSec.toFixed(2)} s longer so the whole line is heard (the generated speech is ${lineSec.toFixed(2)} s long).`)
              // the room that was too short was the end of the video, and it is not any more: the fit's "needs review" about that room is settled
              grown = !roomTarget?.stoppedByVoiceover && roomTarget?.source !== 'selection'
            } else if (over.cutOff) {
              notes.push(`Warning: this line ends ${over.overSec.toFixed(2)} s after the end of the video, so its last words would be cut off in the export. Make the video longer (Duration), set Video length to Flexible in the Smart Speech window, or shorten the line.`)
            }
          }
          if (grown) { if (fit?.steps.length) notes.push(fit.steps.join(' ')) }
          else if (fitSummary) notes.push(fitSummary)
          else if (fit?.steps.length) notes.push(fit.steps.join(' '))
          if (review && !grown) notes.push('This line needs your review (see above).')
          for (const w of timingWarnings ?? []) notes.push(`Warning: ${w}`)
          if (speech && !speech.verified) {
            notes.push('The word timing is estimated, so captions and on-screen text were not moved. Add the voiceover again and allow the timing download to sync them.')
          } else if (speech) {
            // captions from the spoken words, and each brand layer appears when its words are spoken: the one plan the preview, the export and the quality check read
            const textOf = (kind: string) => target.layers.find((l) => l.kind === kind && l.visible)?.text
            const totalFrames = target.durationInFrames + (fit?.extendSec ? Math.ceil(fit.extendSec * fps) : 0)
            const timingPlan = buildTrackTimingPlan({ info: speech, layers: target.layers, brand: { businessName: textOf('businessName') || businessName || undefined, headline: textOf('headline'), offer: textOf('offer'), cta: textOf('cta') }, startSec, fps, videoSec: totalFrames / fps, cueSec, totalFrames, scenes: currentSceneBounds() })
            publishTrackPlan(timingPlan, 'add')
            // the scene each sentence and each brand phrase is heard in (the scenes of the analysed video)
            if (timingPlan.plan.scenes.length > 1 || (timingPlan.plan.scenes[0] && timingPlan.plan.scenes[0].sceneId !== 'video')) {
              const heardIn = timingPlan.sentences.map((st) => `sentence ${st.index + 1} in ${st.sceneId ? sceneLabel(st.sceneId) : 'no scene'}${st.straddles ? ` (runs across ${st.overlaps.filter((o) => o.sec >= 0.15).map((o) => sceneLabel(o.sceneId)).join(' and ')})` : ''}`)
              const said = timingPlan.phrases.filter((p) => p.found).map((p) => `“${p.phrase}” in ${p.sceneId ? sceneLabel(p.sceneId) : 'no scene'}`)
              notes.push(`Scenes: ${heardIn.join(', ')}${said.length ? `; ${said.join(', ')}` : ''}.`)
            }
            if (!(target.captions?.cues?.length)) {
              live.current.updatePreviewComposition({ captions: { enabled: true, cues: timingPlan.captions, style: target.captions?.style ?? DEFAULT_CAPTION_STYLE, language: speech.language } })
              notes.push('Captions were created from the spoken words.')
            } else notes.push('Your existing captions were kept.')
            const plan = timingPlan.visual
            // each cue is a real layer of this composition: its start (and end, when a length was chosen) is set, nothing else is drawn
            plan.patches.forEach((p) => live.current.updatePreviewLayer(p.layerId, { startFrame: p.startFrame, animationDelay: p.animationDelay, ...(p.endFrame !== undefined ? { endFrame: p.endFrame ?? undefined } : {}) }))
            // price, testimonial, lower third, motion graphic, transition and clip cues the person set up in "Show when spoken": same measured word times
            const saved = live.current.previewSettings.spokenCues
            if (saved?.length) {
              const ps = live.current.previewSettings
              const itemSettings = { shapes: ps.shapes, lotties: ps.lotties, videoLayers: ps.videoLayers, width: ps.width, height: ps.height }
              const sc = planSpokenCues(saved, { layers: target.layers, items: itemSettings, info: speech, trackStartSec: startSec, fps, totalFrames, cueSec })
              sc.layerPatches.forEach((x) => live.current.updatePreviewLayer(x.layerId, x.patch))
              const ip = itemPatchesFor(sc, itemSettings)
              if (Object.keys(ip).length) live.current.updatePreviewComposition(ip)
              if (sc.rows.length) notes.push(`Cues placed at the spoken words: ${sc.rows.map((r) => `${r.phrase} at ${r.startSec.toFixed(2)} s`).join(', ')}.`)
              for (const m of sc.missing) notes.push(`${m.id}: ${m.reason}`)
            }
            if (plan.patches.length) notes.push(`${plan.patches.length} on-screen item${plan.patches.length === 1 ? '' : 's'} now appear when spoken: ${plan.cues.map((c) => `${c.trigger} at ${c.startSec.toFixed(2)} s`).join(', ')}.`)
            if (!plan.patches.length && !plan.missing.length) notes.push(`No on-screen business name, headline, offer or call-to-action text was found to sync (layers: ${target.layers.map((l) => `${l.kind}${l.visible ? '' : ' (hidden)'}${textOf(l.kind) ? '' : ' (no text)'}`).join(', ') || 'none'}).`)
            if (plan.missing.length) notes.push(`Not spoken, so left where they were: ${plan.missing.join(', ')}.`)
          }
          setStatus(notes.join(' '))
        } catch (e) {
          setStatus(`Could not add the speech: ${e instanceof Error ? e.message : String(e)}`)
        }
      },
    })
  }, [addAudioTrack, removeAudioTrack, businessName, previewSettings?.audioTracks, previewVideo?.audioUrl, profile])

  return { openSpeech, status }
}
