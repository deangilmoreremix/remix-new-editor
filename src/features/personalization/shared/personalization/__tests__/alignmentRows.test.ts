/**
 * Alignment rows: sentence/phrase to scene, meaning to picture (with precision on a hand-labelled sample), placement, pauses, offset,
 * low confidence, approved timing, locked boundaries, warnings and the one timing plan. Real functions, no mocks.
 * WRITE_EVIDENCE=<dir> writes the measured numbers of the semantic sample as JSON.
 */
import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import sample from './fixtures/semantic-labelled.json'
import { matchPhrasesToScenes, matchSemantic, matchSentencesToScenes, sentenceTimes, SEMANTIC_MIN_MARGIN, SEMANTIC_MIN_SCORE, stem } from '../localAI/alignment/sceneMatch'
import { applyPauses, estimateOffset, lowConfidenceWords, placeNarration, planPauses, retime, shiftWords, syncWarnings } from '../localAI/alignment/timingAdjust'
import { buildTrackTimingPlan } from '../localAI/speech/trackTimingPlan'
import { normalizeSpeechInfo, type SpeechTrackInfo } from '../preview/audioMix'
import type { PreviewLayer } from '../preview/types'

const w = (word: string, s: number, e: number, confidence?: number) => ({ word, startSec: s, endSec: e, ...(confidence !== undefined ? { confidence } : {}) })
const LINE: SpeechTrackInfo = {
  language: 'en', script: 'Hi Sarah, welcome to Acme Dental. Teeth whitening for fifty dollars. Call us today.', source: 'transcribed', verified: true, confidence: 0.82,
  words: [w('Hi', 0.1, 0.3, 0.9), w('Sarah,', 0.35, 0.8, 0.9), w('welcome', 0.9, 1.3, 0.9), w('to', 1.3, 1.4, 0.9), w('Acme', 1.45, 1.75, 0.25), w('Dental.', 1.75, 2.2, 0.25),
    w('Teeth', 2.3, 2.6, 0.9), w('whitening', 2.6, 3.1, 0.9), w('for', 3.1, 3.25, 0.9), w('fifty', 3.25, 3.6, 0.9), w('dollars.', 3.6, 4.1, 0.9), w('Call', 4.15, 4.4, 0.9), w('us', 4.4, 4.55, 0.9), w('today.', 4.55, 5.0, 0.9)],
}

describe('sentence and phrase to scene (ALN-012, ALN-013)', () => {
  const scenes = [{ id: 'intro', startSec: 0, endSec: 2.25 }, { id: 'offer', startSec: 2.25, endSec: 4.12 }, { id: 'close', startSec: 4.12, endSec: 8 }]
  it('splits the timed words into sentences with their own times', () => {
    const s = sentenceTimes(LINE)
    expect(s.map((x) => x.text)).toEqual(['Hi Sarah, welcome to Acme Dental.', 'Teeth whitening for fifty dollars.', 'Call us today.'])
    expect(s[1].startSec).toBe(2.3); expect(s[1].endSec).toBe(4.1)
  })
  it('puts each sentence in the scene it is heard in', () => {
    expect(matchSentencesToScenes(sentenceTimes(LINE), scenes, 0).map((x) => x.sceneId)).toEqual(['intro', 'offer', 'close'])
  })
  it('shifts with the voiceover start and reports a sentence that crosses a boundary, and a locked one', () => {
    const r = matchSentencesToScenes(sentenceTimes(LINE), [{ id: 'a', startSec: 0, endSec: 3, locked: true }, { id: 'b', startSec: 3, endSec: 9 }], 0)
    expect(r[1].straddles).toBe(true); expect(r[1].crossesLocked).toBe(true); expect(r[0].straddles).toBe(false)
    expect(matchSentencesToScenes(sentenceTimes(LINE), scenes, 2.2)[0].sceneId).toBe('offer')
  })
  it('a sentence outside every scene has no scene', () => {
    expect(matchSentencesToScenes(sentenceTimes(LINE), [{ id: 'x', startSec: 10, endSec: 12 }], 0)[0].sceneId).toBeNull()
  })
  it('finds a phrase, its scene and its sentence; a phrase never spoken is not found', () => {
    const h = matchPhrasesToScenes(LINE, [{ id: 'business', phrase: 'Acme Dental' }, { id: 'offer', phrase: 'teeth whitening' }, { id: 'cta', phrase: 'Call us' }, { id: 'ghost', phrase: 'free parking' }], scenes, 0)
    expect(h.map((x) => [x.id, x.found, x.sceneId, x.sentenceIndex])).toEqual([['business', true, 'intro', 0], ['offer', true, 'offer', 1], ['cta', true, 'close', 2], ['ghost', false, undefined, undefined]])
    expect(h[0].startSec).toBe(1.45)
  })
})

describe('meaning to picture (ALN-014)', () => {
  const sets = sample.sets as Record<string, Record<string, string>>
  const held = (sample as unknown as { heldOutSets: Record<string, Record<string, string>>; heldOutCases: Array<{ set: string; text: string; expect: string | null }> })
  const run = (cases: Array<{ set: string; text: string; expect: string | null }>, from: Record<string, Record<string, string>>) => {
    let offered = 0, right = 0, positives = 0, falseOffers = 0, nulls = 0
    const misses: string[] = []
    for (const c of cases) {
      const r = matchSemantic(c.text, Object.entries(from[c.set]).map(([id, text]) => ({ id, text })))
      if (c.expect) positives++; else nulls++
      if (r.best) { offered++; if (r.best.id === c.expect) right++; else { if (!c.expect) falseOffers++; misses.push(`${c.text} -> ${r.best.id} (wanted ${c.expect})`) } }
      else if (c.expect) misses.push(`${c.text} -> no match (wanted ${c.expect}; ${r.reason})`)
    }
    return { cases: cases.length, offered, right, precision: +(right / Math.max(1, offered)).toFixed(3), recall: +(right / Math.max(1, positives)).toFixed(3), falseOffersOnNoMatchSentences: `${falseOffers}/${nulls}`, misses }
  }
  const first = run(sample.cases as never, sets), second = run(held.heldOutCases, held.heldOutSets)
  it('is right when it offers a picture, on the sample the thresholds were chosen from', () => { expect(first.precision).toBeGreaterThanOrEqual(0.95); expect(first.recall).toBeGreaterThanOrEqual(0.9) })
  it('holds up on sentences written after the thresholds were fixed', () => { expect(second.precision).toBeGreaterThanOrEqual(0.8); expect(second.recall).toBeGreaterThanOrEqual(0.7) })
  it('says "no match" for a sentence about nothing in the pictures, and "ambiguous" for a tie', () => {
    const c = Object.entries(sets.dental).map(([id, text]) => ({ id, text }))
    expect(matchSemantic('Thank you for watching.', c).best).toBeNull()
    expect(matchSemantic('Thank you for watching.', c).reason).toMatch(/No picture is close enough/)
    expect(matchSemantic('whitening', [{ id: 'a', text: 'Teeth whitening kit' }, { id: 'b', text: 'Teeth whitening gel' }]).reason).toMatch(/about equally/)
    expect(matchSemantic('x', []).reason).toMatch(/no pictures/)
  })
  it('stems whitening and whiten to the same word', () => { expect(stem('whitening')).toBe(stem('whiten')); expect(stem('dentists')).toBe(stem('dentist')) })
  it('writes the measured precision when asked', () => {
    const dir = process.env.WRITE_EVIDENCE
    if (!dir) return
    fs.mkdirSync(dir, { recursive: true })
    fs.writeFileSync(path.join(dir, 'semantic-precision.json'), JSON.stringify({ method: 'word stems + character trigrams, TF-IDF weighted among the candidates, cosine; no model, no download', thresholds: { minScore: SEMANTIC_MIN_SCORE, minMargin: SEMANTIC_MIN_MARGIN }, sample: sample.note, tunedSample: first, heldOut: { note: (sample as unknown as { heldOutNote: string }).heldOutNote, ...second } }, null, 2))
  })
})

describe('placement (ALN-018)', () => {
  it('goes just after the start when it fits', () => { const p = placeNarration({ speechSec: 5, videoSec: 10 }); expect(p.startSec).toBe(0.3); expect(p.fits).toBe(true) })
  it('goes after the voiceover that is already there', () => {
    const p = placeNarration({ speechSec: 3, videoSec: 12, windows: [{ startSec: 0, endSec: 5 }], preferredStartSec: 1 })
    expect(p.startSec).toBe(5.25); expect(p.fits).toBe(true); expect(p.reason).toMatch(/after the voiceover/)
  })
  it('uses the asked-for start when it is free', () => expect(placeNarration({ speechSec: 2, videoSec: 10, preferredStartSec: 4 }).startSec).toBe(4))
  it('says so when nothing fits', () => {
    const p = placeNarration({ speechSec: 9, videoSec: 8 }); expect(p.fits).toBe(false); expect(p.overflowSec).toBeCloseTo(1.3, 2); expect(p.reason).toMatch(/runs 1\.30 s past the end/)
  })
})

describe('natural pauses (ALN-019)', () => {
  it('plans silence only where the gap is shorter than wanted', () => {
    const p = planPauses(LINE)
    expect(p.filter((x) => x.kind === 'sentence').map((x) => [x.afterWord, x.addSec])).toEqual([[5, 0.25], [10, 0.3]])
    expect(p.filter((x) => x.kind === 'clause').map((x) => x.afterWord)).toEqual([1])
  })
  it('adds the silence to the samples and moves the later words by exactly what was added', () => {
    const sr = 1000, samples = new Float32Array(5200).fill(0.5)
    const plan = planPauses(LINE)
    const out = applyPauses(samples, sr, LINE.words, plan)
    const added = plan.reduce((a, x) => a + x.addSec, 0)
    expect(out.addedSec).toBeCloseTo(added, 3); expect(out.samples.length).toBe(5200 + Math.round(added * sr))
    expect(out.words[0].startSec).toBe(0.1)
    expect(out.words[6].startSec).toBeCloseTo(2.3 + plan.filter((p) => p.atSec < 2.3).reduce((a, x) => a + x.addSec, 0), 3)
    // inserted samples are silence
    expect(out.samples.slice(Math.round(plan[1].atSec * sr + plan[0].addSec * sr), Math.round(plan[1].atSec * sr + plan[0].addSec * sr) + 10).every((v) => v === 0)).toBe(true)
  })
  it('leaves a long enough gap alone and an untimed line unchanged', () => {
    expect(planPauses({ ...LINE, words: [w('One.', 0, 1), w('Two.', 2, 3)], script: 'One. Two.' })).toEqual([])
    expect(applyPauses(new Float32Array(10), 10, [], []).addedSec).toBe(0)
  })
})

describe('offset correction (ALN-021)', () => {
  const heard = LINE.words.map((x) => ({ word: x.word.replace(/[.,]/g, ''), startSec: x.startSec + 0.18 }))
  it('measures a constant shift between planned and heard words', () => {
    const o = estimateOffset(LINE.words, heard)!
    expect(o.offsetSec).toBe(0.18); expect(o.matched).toBe(14); expect(o.residualSec).toBeLessThan(0.001)
  })
  it('shifts every word, never before zero, and does nothing for a tiny shift', () => {
    expect(shiftWords(LINE.words, 0.18)![0].startSec).toBe(0.28)
    expect(shiftWords(LINE.words, -0.5)![0].startSec).toBe(0)
    expect(shiftWords(LINE.words, 0.01)).toBeNull()
  })
  it('refuses to guess from fewer than three matched words', () => expect(estimateOffset(LINE.words, [{ word: 'Hi', startSec: 1 }])).toBeNull())
  it('reports a spread when the words are not simply shifted', () => {
    const wobble = LINE.words.map((x, i) => ({ word: x.word, startSec: x.startSec + (i % 2 ? 0.5 : 0) }))
    expect(estimateOffset(LINE.words, wobble)!.residualSec).toBeGreaterThan(0.3)
  })
})

describe('low confidence (ALN-024) and approved timing (ALN-027)', () => {
  it('lists the words that were not heard', () => expect(lowConfidenceWords(LINE).map((x) => x.word)).toEqual(['Acme', 'Dental.']))
  it('flags every word of estimated timing', () => expect(lowConfidenceWords({ ...LINE, source: 'estimated', confidence: 0.9 }).length).toBe(14))
  it('does not flag a word the person set by hand', () => expect(lowConfidenceWords({ ...LINE, words: LINE.words.map((x) => ({ ...x, edited: true })) })).toEqual([]))
  const measured = { source: 'transcribed' as const, verified: true, confidence: 0.9, words: LINE.words.map((x) => ({ ...x, startSec: x.startSec + 0.4, endSec: x.endSec + 0.4 })) }
  it('keeps approved timing when the same audio is measured again', () => {
    const r = retime({ ...LINE, approved: true }, measured, { audioChanged: false })
    expect(r.kept).toBe(true); expect(r.info.words[0].startSec).toBe(0.1)
  })
  it('keeps hand-corrected words too', () => expect(retime({ ...LINE, words: [{ ...LINE.words[0], edited: true }, ...LINE.words.slice(1)], edited: 1 }, measured, { audioChanged: false }).kept).toBe(true))
  it('replaces approved timing when the audio is new, and says the approval was dropped', () => {
    const r = retime({ ...LINE, approved: true }, measured, { audioChanged: true })
    expect(r.kept).toBe(false); expect(r.info.words[0].startSec).toBe(0.5); expect(r.info.approved).toBeUndefined(); expect(r.note).toMatch(/approval was dropped/)
  })
  it('applies a measurement when nothing was approved', () => expect(retime(LINE, measured, { audioChanged: false }).kept).toBe(false))
  it('approval survives a save and load; unknown values do not', () => {
    expect(normalizeSpeechInfo({ ...LINE, approved: true })?.approved).toBe(true)
    expect(normalizeSpeechInfo({ ...LINE, approved: 'yes' })?.approved).toBeUndefined()
    expect(normalizeSpeechInfo(LINE)?.words[4].confidence).toBe(0.25)
  })
})

describe('warnings (ALN-034) and locked boundaries (ALN-026)', () => {
  const base = { info: LINE, startSec: 0, videoSec: 8 }
  it('is quiet for good timing except the words that were guessed', () => expect(syncWarnings(base).map((x) => x.code)).toEqual(['guessed-words']))
  it('warns about estimated timing, low confidence, a line past the end, and a line before the start', () => {
    expect(syncWarnings({ ...base, info: { ...LINE, source: 'estimated', verified: false } }).map((x) => x.code)).toContain('estimated')
    expect(syncWarnings({ ...base, info: { ...LINE, confidence: 0.3 } }).map((x) => x.code)).toContain('low-confidence')
    expect(syncWarnings({ ...base, videoSec: 4 }).find((x) => x.code === 'past-end')!.message).toMatch(/ends at 5\.00 s but the video ends at 4\.00 s/)
    expect(syncWarnings({ ...base, startSec: -1 }).map((x) => x.code)).toContain('before-start')
  })
  it('names a sentence that crosses a locked boundary, and stays quiet for an unlocked one', () => {
    const locked = syncWarnings({ ...base, scenes: [{ id: 'scene 1', startSec: 0, endSec: 3, locked: true }, { id: 'scene 2', startSec: 3, endSec: 8 }] })
    expect(locked.find((x) => x.code === 'crosses-locked')!.message).toMatch(/Sentence 2 .* locked boundary of scene 1/)
    expect(syncWarnings({ ...base, scenes: [{ id: 'scene 1', startSec: 0, endSec: 3 }, { id: 'scene 2', startSec: 3, endSec: 8 }] }).map((x) => x.code)).not.toContain('crosses-locked')
  })
  it('reports a cue far from its word and a phrase never spoken', () => {
    const r = syncWarnings({ ...base, cues: [{ layerId: 'offer', trigger: 'offer', startSec: 2.22 }], shownAtSec: { offer: 3.2 }, missing: ['cta'] })
    expect(r.find((x) => x.code === 'cue-off')!.message).toMatch(/\+0\.98 s/); expect(r.map((x) => x.code)).toContain('phrase-missing')
  })
  it('has nothing to synchronise without words', () => expect(syncWarnings({ ...base, info: { ...LINE, words: [] } })[0].code).toBe('no-words'))
})

describe('the one timing plan (ALN-010, ALN-011)', () => {
  const layer = (kind: string, text: string, id = kind) => ({ id, kind, text, visible: true, startFrame: 0, animationDelay: 12 }) as unknown as PreviewLayer
  const layers = [layer('businessName', 'Acme Dental'), layer('offer', 'Teeth whitening'), layer('cta', 'Call us today')]
  const brand = { businessName: 'Acme Dental', offer: 'Teeth whitening', cta: 'Call us today' }
  const p = buildTrackTimingPlan({ info: LINE, layers, brand, startSec: 1, fps: 30, videoSec: 9, trackId: 't1', scenes: [{ id: 'one', startSec: 0, endSec: 3.3 }, { id: 'two', startSec: 3.3, endSec: 9 }] })
  it('holds the words, captions and cues of each scene, moved by the voiceover start', () => {
    expect(p.plan.scenes.map((s) => [s.sceneId, s.words.length])).toEqual([['one', 6], ['two', 8]])
    expect(p.plan.scenes[0].words[0].startSec).toBe(1.1)
    expect(p.plan.scenes.flatMap((s) => s.visualCues).map((c) => c.trigger).sort()).toEqual(['businessName', 'cta', 'offer'])
  })
  it('the drawn captions and the layer changes are the plan', () => {
    expect(p.captions.map((c) => c.text)).toEqual(['Hi Sarah, welcome to Acme Dental.', 'Teeth whitening for fifty dollars.', 'Call us today.'])
    expect(p.captions[0].start).toBeCloseTo(1.1, 3)
    const offerCue = p.visual.cues.find((c) => c.trigger === 'offer')!
    expect(offerCue.startSec).toBeCloseTo(Math.round((1 + 2.3 - 0.08) * 30) / 30, 3)
    expect(p.visual.patches.find((x) => x.layerId === 'offer')!.startFrame).toBe(Math.round((1 + 2.3 - 0.08) * 30))
  })
  it('knows the sentences, phrases, and the guessed words', () => {
    expect(p.sentences.map((s) => s.sceneId)).toEqual(['one', 'two', 'two'])
    expect(p.phrases.find((x) => x.id === 'businessName')!.sceneId).toBe('one')
    expect(p.lowConfidence.map((x) => x.word)).toEqual(['Acme', 'Dental.'])
  })
  it('estimated timing yields no captions and no cues, and says why', () => {
    const e = buildTrackTimingPlan({ info: { ...LINE, source: 'estimated', verified: false }, layers, brand, startSec: 0, fps: 30, videoSec: 9 })
    expect(e.captions).toEqual([]); expect(e.visual.patches).toEqual([]); expect(e.visual.skipped).toMatch(/estimated/); expect(e.warnings.map((x) => x.code)).toContain('estimated')
  })
})

describe('sentenceTimes with a recogniser that splits tokens differently (feat1)', () => {
  it('still ends each sentence on its last word when the word counts differ', () => {
    const w = (word: string, i: number) => ({ word, startSec: i * 0.3, endSec: i * 0.3 + 0.25, confidence: 0.9 })
    // the script has "$50" (one token) but the recogniser heard "50 dollars" (two); no word carries a closing mark
    const words = ['Welcome', 'to', 'Acme', 'Teeth', 'whitening', 'for', '50', 'dollars', 'Call', 'us', 'today'].map(w)
    const out = sentenceTimes({ words, script: 'Welcome to Acme. Teeth whitening for $50 dollars. Call us today.' } as never)
    expect(out.map((s) => s.text)).toEqual(['Welcome to Acme', 'Teeth whitening for 50 dollars', 'Call us today'])
  })
})
