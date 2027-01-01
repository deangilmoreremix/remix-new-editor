/**
 * Matching narration to scenes and to pictures.
 *
 *  - sentence to scene: each spoken sentence is put in the scene it is mostly heard in (by time), and a sentence that crosses a scene
 *    boundary is reported rather than hidden.
 *  - phrase to scene: a phrase (the business name, the offer, the call to action) is found in the timed words and put in the scene it is heard in.
 *  - meaning to picture: a sentence is matched to the most fitting picture by what the picture is called, with a free local lexical method
 *    (word stems plus character trigrams, weighted by how rare each piece is among the candidates). No model is downloaded and nothing leaves the
 *    browser. It is a ranking with a score, never a certainty: a weak match is reported as "no match", never forced.
 */
import type { SpeechTrackInfo } from '../../preview/audioMix'

type Words = SpeechTrackInfo['words']

export interface SceneBound { id: string; startSec: number; endSec: number; locked?: boolean }
export interface SentenceTime { index: number; text: string; /** seconds in the speech file */ startSec: number; endSec: number; firstWord: number; /** exclusive */ lastWord: number }
export interface SentenceScene extends SentenceTime {
  /** The scene it is mostly heard in, or null when it is outside every scene. */
  sceneId: string | null
  /** Seconds heard in each scene it touches. */
  overlaps: Array<{ sceneId: string; sec: number }>
  /** Heard in more than one scene (each for at least `minStraddleSec`). */
  straddles: boolean
  /** True when a boundary it crosses is locked. */
  crossesLocked: boolean
}

const wordsOf = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[\p{M}\p{P}\p{S}]+/gu, ' ').split(/\s+/).filter(Boolean)
const norm = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[\p{M}\p{P}\p{S}\s]+/gu, '')
const END = /[.!?。！？]$/

/** The sentences of a timed line, each with the first and last word time. The words are the timed words, so every sentence has a time. */
export function sentenceTimes(info: Pick<SpeechTrackInfo, 'words' | 'script'>): SentenceTime[] {
  const out: SentenceTime[] = []
  let from = 0
  const flush = (to: number) => {
    if (to <= from) return
    const part = info.words.slice(from, to)
    out.push({ index: out.length, text: part.map((w) => w.word).join(' '), startSec: part[0].startSec, endSec: part[part.length - 1].endSec, firstWord: from, lastWord: to })
    from = to
  }
  // a sentence ends on a word that carries its closing mark; the script's own sentence marks are used when the timed words dropped them
  const scriptEnds = new Set<number>()
  {
    let n = 0
    for (const part of info.script.split(/(?<=[.!?。！？])\s*/u).map((p) => p.trim()).filter(Boolean)) { n += wordsOf(part).length; scriptEnds.add(n) }
    if (n !== info.words.length) {
      // the recogniser split some tokens differently (a phone number, "$50"): end each sentence on the next timed word that is the sentence's last word
      scriptEnds.clear()
      const key = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '')
      let cursor = 0
      for (const part of info.script.split(/(?<=[.!?。！？])\s*/u).map((p) => p.trim()).filter(Boolean)) {
        const last = key(part.split(/\s+/).filter((t) => key(t)).pop() ?? '')
        if (!last) continue
        let at = -1
        for (let i = cursor; i < info.words.length; i++) { if (key(info.words[i].word) === last) { at = i; break } }
        if (at >= 0) { scriptEnds.add(at + 1); cursor = at + 1 }
      }
    }
  }
  info.words.forEach((w, i) => { if (END.test(w.word) || scriptEnds.has(i + 1)) flush(i + 1) })
  flush(info.words.length)
  return out
}

export function matchSentencesToScenes(sentences: readonly SentenceTime[], scenes: readonly SceneBound[], speechStartSec: number, minStraddleSec = 0.15): SentenceScene[] {
  return sentences.map((s) => {
    const a = speechStartSec + s.startSec, b = speechStartSec + s.endSec
    const overlaps = scenes.map((sc) => ({ sceneId: sc.id, sec: Math.max(0, Math.min(b, sc.endSec) - Math.max(a, sc.startSec)) })).filter((o) => o.sec > 0)
    const best = overlaps.reduce<{ sceneId: string; sec: number } | null>((m, o) => (!m || o.sec > m.sec ? o : m), null)
    const touched = overlaps.filter((o) => o.sec >= minStraddleSec)
    const crossed = touched.length > 1
    // a boundary is crossed when a locked scene ends or starts inside the sentence
    const crossesLocked = crossed && scenes.some((sc) => sc.locked && ((sc.endSec > a && sc.endSec < b) || (sc.startSec > a && sc.startSec < b)))
    return { ...s, sceneId: best?.sceneId ?? null, overlaps, straddles: crossed, crossesLocked }
  })
}

export interface PhraseHit { id: string; phrase: string; found: boolean; /** seconds in the speech file */ startSec?: number; endSec?: number; /** the timed word index it starts at */ wordIndex?: number; sceneId?: string | null; sentenceIndex?: number }

/** Where each phrase is spoken: the first place its words appear in order, and the scene and sentence it is heard in. */
export function matchPhrasesToScenes(info: Pick<SpeechTrackInfo, 'words' | 'script'>, phrases: ReadonlyArray<{ id: string; phrase: string }>, scenes: readonly SceneBound[], speechStartSec: number): PhraseHit[] {
  const heard = info.words.map((w) => norm(w.word))
  const sentences = sentenceTimes(info)
  return phrases.map((p) => {
    const want = wordsOf(p.phrase).map(norm).filter(Boolean)
    if (!want.length) return { id: p.id, phrase: p.phrase, found: false }
    let at = -1
    for (let i = 0; i + want.length <= heard.length && at < 0; i++) if (want.every((x, k) => heard[i + k] === x)) at = i
    if (at < 0) return { id: p.id, phrase: p.phrase, found: false }
    const startSec = info.words[at].startSec, endSec = info.words[at + want.length - 1].endSec
    const t = speechStartSec + startSec
    const sc = scenes.find((s) => t >= s.startSec && t < s.endSec) ?? null
    return { id: p.id, phrase: p.phrase, found: true, startSec, endSec, wordIndex: at, sceneId: sc?.id ?? null, sentenceIndex: sentences.find((s) => at >= s.firstWord && at < s.lastWord)?.index }
  })
}

// ── meaning to picture ────────────────────────────────────────────────────────────────────────────────────────────────
const STOP = new Set(('a an the and or of for to in on at by with from your our we you i it is are was be this that these those as so if then than can will just all any more most ' +
  'el la los las un una unos unas y o de del para por en con su sus es son que se lo al ' +
  'le les des du et ou pour dans sur avec votre vos nous vous est sont ce cette ' +
  'der die das ein eine und oder fur mit von zu im ist sind ihr ihre wir sie').split(' '))

/** Light suffix stripping, enough for whitening ~ whiten, dentists ~ dentist, plumbing ~ plumber. Not a full stemmer. */
export function stem(w: string): string {
  let s = w
  for (const suf of ['ations', 'ation', 'ings', 'ing', 'ers', 'er', 'ies', 'es', 'ed', 's', 'al', 'ly']) if (s.length > suf.length + 3 && s.endsWith(suf)) { s = s.slice(0, -suf.length); break }
  return s
}
const termsOf = (text: string): string[] => wordsOf(text).filter((w) => !STOP.has(w) && w.length > 1).map(stem)
const trigrams = (w: string): string[] => { const p = `#${w}#`; const out: string[] = []; for (let i = 0; i + 3 <= p.length; i++) out.push(p.slice(i, i + 3)); return out }
const features = (text: string): Map<string, number> => {
  const m = new Map<string, number>()
  for (const t of termsOf(text)) { m.set(`w:${t}`, (m.get(`w:${t}`) ?? 0) + 2); for (const g of trigrams(t)) m.set(`g:${g}`, (m.get(`g:${g}`) ?? 0) + 1) }
  return m
}

export interface SemanticCandidate { id: string; /** What the picture is called or shows: its name, tags, alt text. */ text: string }
export interface SemanticMatch { id: string; score: number }
export interface SemanticResult { best: SemanticMatch | null; ranked: SemanticMatch[]; /** Why there is no best match, when that is so. */ reason?: string }

/** The score under which a match is not offered. Chosen from the labelled sample in docs/evidence/smart-speech/align/semantic-precision.json. */
export const SEMANTIC_MIN_SCORE = 0.15
/** The best match must beat the runner-up by this much, else the choice is reported as ambiguous. */
export const SEMANTIC_MIN_MARGIN = 0.05

/** Ranks pictures for a sentence: cosine of the weighted word-stem and trigram features, each feature weighted by how rare it is among the candidates. */
export function matchSemantic(sentence: string, candidates: readonly SemanticCandidate[], opts: { minScore?: number; minMargin?: number } = {}): SemanticResult {
  if (!candidates.length) return { best: null, ranked: [], reason: 'There are no pictures to choose from.' }
  const docs = candidates.map((c) => ({ id: c.id, f: features(c.text) }))
  const df = new Map<string, number>()
  for (const d of docs) for (const k of d.f.keys()) df.set(k, (df.get(k) ?? 0) + 1)
  const idf = (k: string) => Math.log(1 + docs.length / (1 + (df.get(k) ?? 0)))
  const weigh = (f: Map<string, number>) => { const w = new Map<string, number>(); for (const [k, v] of f) w.set(k, v * idf(k)); return w }
  const q = weigh(features(sentence))
  const dot = (a: Map<string, number>, b: Map<string, number>) => { let s = 0; for (const [k, v] of a) { const o = b.get(k); if (o) s += v * o } return s }
  const len = (a: Map<string, number>) => Math.sqrt(dot(a, a))
  const ql = len(q)
  const ranked = docs.map((d) => { const w = weigh(d.f); const l = len(w); return { id: d.id, score: ql && l ? dot(q, w) / (ql * l) : 0 } }).sort((a, b) => b.score - a.score)
  const min = opts.minScore ?? SEMANTIC_MIN_SCORE, margin = opts.minMargin ?? SEMANTIC_MIN_MARGIN
  const top = ranked[0], next = ranked[1]
  if (!top || top.score < min) return { best: null, ranked, reason: `No picture is close enough to this sentence (best ${top ? top.score.toFixed(2) : '0.00'}, needs ${min.toFixed(2)}).` }
  if (next && top.score - next.score < margin) return { best: null, ranked, reason: `Two pictures fit about equally well (${top.score.toFixed(2)} and ${next.score.toFixed(2)}); choose one.` }
  return { best: top, ranked }
}
