import { describe, expect, it } from 'vitest'
import { overlappingVoiceovers, renderBlockers, runProjectQa, voiceWindow, type ProjectQaInput } from '../localAI/qa/projectQa'
import type { AudioTrack, SpeechTrackInfo } from '../preview/audioMix'
import type { PreviewLayer } from '../preview/types'

const layer = (o: Partial<PreviewLayer> & { id: string; kind: PreviewLayer['kind'] }): PreviewLayer => ({ visible: true, x: 0, y: 0, scale: 1, animation: 'none', animationDelay: 0, startFrame: 0, opacity: 1, ...o })
const speech = (script = 'Hi Sarah, welcome to Acme Dental', o: Partial<SpeechTrackInfo> = {}): SpeechTrackInfo => ({ language: 'en', script, source: 'transcribed', verified: true, confidence: 0.8, words: [{ word: 'Hi', startSec: 0.1, endSec: 0.4 }, { word: 'Sarah', startSec: 0.5, endSec: 1 }, { word: 'welcome', startSec: 1.1, endSec: 1.6 }, { word: 'Acme', startSec: 1.7, endSec: 2 }, { word: 'Dental', startSec: 2, endSec: 2.5 }], ...o })
const track = (id: string, o: Partial<AudioTrack> = {}): AudioTrack => ({ id, url: `blob:${id}`, name: id, kind: 'voiceover', volume: 1, fadeIn: 0, fadeOut: 0, start: 0, trimStart: 0, muted: false, ...o })
const base = (o: Partial<ProjectQaInput> = {}): ProjectQaInput => ({ fps: 30, durationInFrames: 300, layers: [], tracks: [], ...o })
const by = (cs: ReturnType<typeof runProjectQa>, id: string) => cs.find((c) => c.id === id)

describe('runProjectQa', () => {
  it('blocks on a raw token in overlay text, brand text, a script or a caption, and clears when resolved', () => {
    const t = (txt: string) => by(runProjectQa(base({ layers: [layer({ id: 'h', kind: 'headline', text: txt })] })), 'tokens')!
    expect(t('Hi {{firstName}}')).toMatchObject({ status: 'fail', hard: true })
    expect(t('Hi Sarah').status).toBe('pass')
    expect(by(runProjectQa(base({ texts: { headline: 'Hello {{business}}' } })), 'tokens')?.status).toBe('fail')
    expect(by(runProjectQa(base({ tracks: [track('a', { speech: speech('Hi {{name}}') })] })), 'tokens')?.hard).toBe(true)
    expect(by(runProjectQa(base({ captions: { enabled: true, cues: [{ id: '1', start: 0, end: 1, text: '{{x}}' }] } })), 'tokens')?.status).toBe('fail')
    // a hidden layer does not reach the video
    expect(by(runProjectQa(base({ layers: [layer({ id: 'h', kind: 'headline', text: '{{x}}', visible: false })] })), 'tokens')?.status).toBe('pass')
  })
  it('warns when a detail the line says has changed, with a button that updates the line; passes when nothing changed', () => {
    const t = track('v', { speech: speech('Hi Sarah, welcome to Acme Dental', { values: { business: 'Acme Dental' } }) })
    const stale = by(runProjectQa(base({ tracks: [t], expectedSpoken: { business: 'Bright Smile' } })), 'stale-v')!
    expect(stale.status).toBe('warn')
    expect(stale.detail).toContain('“Acme Dental” is now “Bright Smile”')
    expect(stale.action).toMatchObject({ op: 'speakAgain', label: 'Update the spoken line', target: 'v' })
    expect(by(runProjectQa(base({ tracks: [t], expectedSpoken: { business: 'Acme Dental' } })), 'stale-v')?.status).toBe('pass')
    expect(by(runProjectQa(base({ tracks: [track('w', { speech: speech() })], expectedSpoken: { business: 'Bright Smile' } })), 'stale-w')).toBeUndefined()
  })
  it('compares the recipient and business with the resolved text; never claims a name that is absent', () => {
    const layers = [layer({ id: 'b', kind: 'businessName', text: 'Acme Dental' })]
    const ok = runProjectQa(base({ layers, recipient: { business: 'acme  dental', name: 'Sarah' } }))
    expect(by(ok, 'recipientBusiness')?.status).toBe('pass')
    expect(by(ok, 'recipientName')?.status).toBe('review')
    expect(by(runProjectQa(base({ layers, recipient: { business: 'Other Co' } })), 'recipientBusiness')?.status).toBe('warn')
    expect(by(runProjectQa(base({ layers })), 'recipient')?.status).toBe('not-checked')
  })
  it('QA-023/024: project details must be in an overlay, script or caption (the form echo does not count); a name or business that is really an e-mail address is a mapping problem', () => {
    const layers = [layer({ id: 'b', kind: 'businessName', text: 'Acme Dental' }), layer({ id: 'o', kind: 'offer', text: 'Free whitening' })]
    const ok = runProjectQa(base({ layers, recipient: { business: 'Acme Dental' }, expectedSpoken: { offer: 'Free whitening' } }))
    expect(by(ok, 'personalizedContent')?.status).toBe('pass')
    expect(by(ok, 'recipientMapping')?.status).toBe('pass')
    // the offer is only in the client form text: not in the video
    const echo = runProjectQa(base({ layers, texts: { 'form.cta': 'Call us today' }, recipient: { business: 'Acme Dental' }, expectedSpoken: { cta: 'Call us today', product: 'Whitening Gel' } }))
    const miss = by(echo, 'personalizedContent')!
    expect(miss.status).toBe('warn')
    expect(miss.detail).toContain('call to action "Call us today"')
    expect(miss.detail).toContain('product "Whitening Gel"')
    expect(miss.action).toMatchObject({ op: 'openOverlay' })
    const mapped = by(runProjectQa(base({ layers, recipient: { business: 'owner@acme.test', name: 'Sarah' } })), 'recipientMapping')!
    expect(mapped.status).toBe('warn')
    expect(mapped.detail).toMatch(/e-mail address/)
    expect(by(runProjectQa(base({ layers })), 'recipientMapping')).toBeUndefined()
  })
  it('reports pictures with no file, broken files, and unverifiable ones (not as passed)', () => {
    const logo = layer({ id: 'l', kind: 'logo', imageUrl: 'blob:logo' })
    expect(by(runProjectQa(base({ layers: [logo], assets: { 'blob:logo': { state: 'ok' } } })), 'images')?.status).toBe('pass')
    expect(by(runProjectQa(base({ layers: [logo], assets: { 'blob:logo': { state: 'missing' } } })), 'images')).toMatchObject({ status: 'fail', hard: true })
    expect(by(runProjectQa(base({ layers: [layer({ id: 'p', kind: 'productImage' })] })), 'images')?.status).toBe('fail')
    expect(by(runProjectQa(base({ layers: [logo], assets: { 'blob:logo': { state: 'unknown' } } })), 'images')?.status).toBe('not-checked')
    expect(by(runProjectQa(base({ layers: [logo] })), 'images')?.status).toBe('not-checked')
    expect(by(runProjectQa(base({ layers: [layer({ id: 'l', kind: 'logo' })], brandImages: { logoUrl: 'https://x/logo.png' }, assets: { 'https://x/logo.png': { state: 'ok' } } })), 'images')?.status).toBe('pass')
  })
  it('reports removed, silent and clipped audio and a length longer than the file', () => {
    const t = track('v1', { speech: speech(), length: 5 })
    expect(by(runProjectQa(base({ tracks: [t], assets: { 'blob:v1': { state: 'missing' } } })), 'file-v1')).toMatchObject({ status: 'fail', hard: true })
    expect(by(runProjectQa(base({ tracks: [track('v2', { url: '' })] })), 'file-v2')?.hard).toBe(true)
    expect(by(runProjectQa(base({ tracks: [t], assets: { 'blob:v1': { state: 'ok', rms: 0, peak: 0, seconds: 5 } } })), 'silent-v1')?.status).toBe('fail')
    expect(by(runProjectQa(base({ tracks: [t], assets: { 'blob:v1': { state: 'ok', rms: 0.1, peak: 0.5, seconds: 5 } } })), 'silent-v1')?.status).toBe('pass')
    expect(by(runProjectQa(base({ tracks: [t], assets: { 'blob:v1': { state: 'ok', rms: 0.3, peak: 1, clippedFraction: 0.05, seconds: 5 } } })), 'clip-v1')?.status).toBe('warn')
    // after "Lower the volume" (track volume 0.7) the mix no longer reaches full scale, so the warning clears
    expect(by(runProjectQa(base({ tracks: [{ ...t, volume: 0.7 }], assets: { 'blob:v1': { state: 'ok', rms: 0.3, peak: 1, clippedFraction: 0.05, seconds: 5 } } })), 'clip-v1')).toBeUndefined()
    expect(by(runProjectQa(base({ tracks: [t], assets: { 'blob:v1': { state: 'ok', rms: 0.1, peak: 0.5, seconds: 3 } } })), 'length-v1')?.action?.op).toBe('fitLength')
    expect(by(runProjectQa(base({ tracks: [t] })), 'file-v1')?.status).toBe('not-checked')
    expect(by(runProjectQa(base({ tracks: [t], assets: { 'blob:v1': { state: 'unknown' } } })), 'file-v1')?.status).toBe('not-checked')
  })
  it('checks voiceover windows against the video and against each other', () => {
    const late = by(runProjectQa(base({ tracks: [track('a', { start: 12 })] })), 'window-a')
    expect(late?.status).toBe('fail')
    expect(late?.action?.op).toBe('moveToStart')
    const long = by(runProjectQa(base({ tracks: [track('a', { start: 8, length: 5 })] })), 'window-a')
    expect(long?.detail).toMatch(/13\.00 s.*10\.00 s/)
    expect(long?.action?.op).toBe('extendVideo')
    const a = track('a', { length: 3 }), b = track('b', { start: 2, length: 3 })
    expect(overlappingVoiceovers([a, b])).toHaveLength(1)
    expect(by(runProjectQa(base({ tracks: [a, b] })), 'overlap')).toMatchObject({ status: 'warn' })
    expect(by(runProjectQa(base({ tracks: [a, track('b', { start: 3.2, length: 3 })] })), 'overlap')?.status).toBe('pass')
    expect(voiceWindow(track('s', { speech: speech() }))?.endSec).toBe(2.5)
    expect(voiceWindow(track('n'))).toBeNull()
  })
  it('checks captions against the video and against measured timing; skips drift for estimated timing', () => {
    const t = track('v', { speech: speech() })
    const good = [{ id: '1', start: 0.1, end: 2.5, text: 'Hi Sarah, welcome to Acme Dental' }]
    expect(by(runProjectQa(base({ tracks: [t], captions: { enabled: true, cues: good } })), 'drift-v')?.status).toBe('pass')
    const shifted = [{ id: '1', start: 1.6, end: 4, text: 'Hi Sarah, welcome to Acme Dental' }]
    expect(by(runProjectQa(base({ tracks: [t], captions: { enabled: true, cues: shifted } })), 'drift-v')?.status).toBe('warn')
    expect(by(runProjectQa(base({ tracks: [t], captions: { enabled: true, cues: [{ id: '1', start: 8, end: 9, text: 'x' }] } })), 'drift-v')?.action?.op).toBe('retimeCaptions')
    expect(by(runProjectQa(base({ durationInFrames: 60, tracks: [t], captions: { enabled: true, cues: good } })), 'captionBounds')?.action?.op).toBe('trimCaptions')
    const est = track('e', { speech: speech('a b', { source: 'estimated', verified: false, confidence: 0.3 }) })
    const e = runProjectQa(base({ tracks: [est], captions: { enabled: true, cues: good } }))
    expect(by(e, 'drift-e')).toBeUndefined()
    expect(by(e, 'timing')?.status).toBe('review')
  })
  it('offers to verify estimated timing with the download size, or without once the recogniser is cached', () => {
    const est = track('e', { speech: speech('a b', { source: 'estimated', verified: false, confidence: 0.3 }) })
    const a = by(runProjectQa(base({ tracks: [est], timingMB: 80 })), 'timing')!.action!
    expect(a).toMatchObject({ op: 'verifyTiming', sizeMB: 80 })
    expect(a.label).toBe('Verify timing (downloads Whisper, 80 MB)')
    const c = by(runProjectQa(base({ tracks: [est], timingCached: true })), 'timing')!.action!
    expect(c.label).toBe('Verify timing')
    expect(c.sizeMB).toBeUndefined()
  })
  it('flags on-screen items that appear away from their spoken words', () => {
    const t = track('v', { speech: speech() })
    const late = layer({ id: 'b', kind: 'businessName', text: 'Acme Dental', startFrame: 0 })
    expect(by(runProjectQa(base({ tracks: [t], layers: [late] })), 'cues-v')?.status).toBe('warn')
    const right = layer({ id: 'b', kind: 'businessName', text: 'Acme Dental', startFrame: Math.round((1.7 - 0.08) * 30) })
    expect(by(runProjectQa(base({ tracks: [t], layers: [right] })), 'cues-v')?.status).toBe('pass')
  })
  it('checks a logo or business-name layer that has no text of its own against the business name the person typed', () => {
    const t = track('v', { speech: speech() })
    const late = layer({ id: 'logo', kind: 'logo', text: undefined, startFrame: 0 })
    expect(by(runProjectQa(base({ tracks: [t], layers: [late], recipient: { name: 'Sarah', business: 'Acme Dental' } })), 'cues-v')?.status).toBe('warn')
    const right = layer({ id: 'logo', kind: 'logo', text: undefined, startFrame: Math.round((1.7 - 0.08) * 30) })
    expect(by(runProjectQa(base({ tracks: [t], layers: [right], recipient: { name: 'Sarah', business: 'Acme Dental' } })), 'cues-v')?.status).toBe('pass')
  })
  it('checks the output language, translation quality and right-to-left text; never passes a pair no person has read', () => {
    const ar = track('ar', { speech: speech('مرحبا سارة', { language: 'ar' }) })
    expect(by(runProjectQa(base({ tracks: [ar] })), 'lang-ar')?.status).toBe('pass')
    expect(by(runProjectQa(base({ tracks: [ar] })), 'rtl')?.status).toBe('review')
    expect(by(runProjectQa(base({ tracks: [track('x', { speech: speech('Hello Sarah welcome', { language: 'ar' }) })] })), 'lang-x')?.status).toBe('warn')
    expect(by(runProjectQa(base({ translations: [{ source: 'hello there my friend', output: 'hola hola hola hola hola', from: 'en', to: 'es' }] })), 'translation-es')?.status).toBe('warn')
    expect(by(runProjectQa(base({ translations: [{ source: 'Hello there my friend', output: 'Hola amigo mío', from: 'en', to: 'es' }] })), 'translation-es')?.status).toBe('pass')
    expect(by(runProjectQa(base({ translations: [{ source: 'Hello there my friend', output: 'مرحبا يا صديقي', from: 'en', to: 'ar' }] })), 'translation-ar')?.status).toBe('review')
  })
  it('reports paid-service use from the recorded requests and says when it cannot rule it out', () => {
    expect(by(runProjectQa(base()), 'paid')?.status).toBe('not-checked')
    expect(by(runProjectQa(base({ paid: { calls: [], inspected: 40, complete: true } })), 'paid')?.status).toBe('pass')
    expect(by(runProjectQa(base({ paid: { calls: [], inspected: 250, complete: false } })), 'paid')?.status).toBe('not-checked')
    expect(by(runProjectQa(base({ paid: { calls: [{ service: 'MiniMax', count: 2, example: 'https://api.minimax.io/x' }], inspected: 40, complete: true } })), 'paid')?.status).toBe('warn')
  })
  it('splits blockers into hard (cannot be overridden) and soft', () => {
    const cs = runProjectQa(base({ layers: [layer({ id: 'h', kind: 'headline', text: '{{x}}' })], tracks: [track('a', { length: 3 }), track('b', { start: 1, length: 3 })] }))
    const b = renderBlockers(cs)
    expect(b.hard.map((c) => c.id)).toEqual(['tokens'])
    expect(b.soft.map((c) => c.id)).toContain('overlap')
  })
})
