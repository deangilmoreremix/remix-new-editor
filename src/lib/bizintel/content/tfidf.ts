/**
 * In-house TF-IDF topic extraction and content-gap comparison. No library, no network, no model.
 * Terms are single words and two-word phrases; scoring is term frequency x smoothed inverse document frequency.
 */
export interface TextDoc { id: string; text: string; /** A short label for evidence lines, e.g. a post title. */ label?: string; /** Which competitor or source the document came from. */ group?: string }

const STOP = new Set(('a about above after again against all also am an and any are as at be because been before being below between both but by can could did do does doing down during each few for from further had has have having he her here hers him his how i if in into is it its just like me more most my no nor not now of off on once only or other our out over own same she should so some such than that the their them then there these they this those through to too under until up us very was we were what when where which while who whom why will with would you your yours get got make made new one two see use used using way ways via per com www http https amp').split(' '))

export function stem(w: string): string {
  if (w.length > 4 && w.endsWith('ies')) return `${w.slice(0, -3)}y`
  if (w.length > 4 && /(ses|xes|zes|ches|shes)$/.test(w)) return w.slice(0, -2)
  if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss')) return w.slice(0, -1)
  return w
}

export function tokenize(text: string): string[] {
  return (text.toLowerCase().replace(/https?:\/\/\S+/g, ' ').match(/[\p{L}][\p{L}'-]*/gu) ?? []).map((w) => w.replace(/^['-]+|['-]+$/g, '')).filter(Boolean)
}

/** Unigrams (4+ letters, not stop words) and bigrams of adjacent content words, stemmed lightly. */
export function termsOf(text: string): string[] {
  const toks = tokenize(text)
  const out: string[] = []
  let prev: string | null = null
  for (const raw of toks) {
    const content = raw.length >= 4 && !STOP.has(raw)
    if (!content) { prev = null; continue }
    const w = stem(raw)
    out.push(w)
    if (prev) out.push(`${prev} ${w}`)
    prev = w
  }
  return out
}

export interface Topic { term: string; score: number; docCount: number; groups: number; examples: string[] }

export function extractTopics(docs: readonly TextDoc[], opts: { limit?: number; minDocs?: number } = {}): Topic[] {
  const limit = opts.limit ?? 15
  const minDocs = opts.minDocs ?? 1
  const N = docs.length
  if (!N) return []
  const perDoc = docs.map((d) => {
    const counts = new Map<string, number>()
    for (const t of termsOf(d.text)) counts.set(t, (counts.get(t) ?? 0) + 1)
    return counts
  })
  const df = new Map<string, number>()
  for (const c of perDoc) for (const t of c.keys()) df.set(t, (df.get(t) ?? 0) + 1)
  const score = new Map<string, number>()
  const where = new Map<string, number[]>()
  perDoc.forEach((c, di) => {
    const len = [...c.values()].reduce((a, b) => a + b, 0) || 1
    for (const [t, n] of c) {
      const idf = Math.log((N + 1) / ((df.get(t) ?? 0) + 1)) + 1
      score.set(t, (score.get(t) ?? 0) + (n / len) * idf)
      where.set(t, [...(where.get(t) ?? []), di])
    }
  })
  return [...score.entries()]
    .filter(([t]) => (df.get(t) ?? 0) >= minDocs)
    .map(([term, s]) => {
      const idx = where.get(term) ?? []
      return {
        term, score: Math.round(s * (term.includes(' ') ? 1.4 : 1) * 10000) / 10000, docCount: df.get(term) ?? 0,
        groups: new Set(idx.map((i) => docs[i].group ?? docs[i].id)).size,
        examples: idx.slice(0, 2).map((i) => docs[i].label ?? docs[i].text.slice(0, 80)),
      }
    })
    .sort((a, b) => b.score - a.score || a.term.localeCompare(b.term))
    .slice(0, limit)
}

export interface ContentGap { topic: string; competitorDocs: number; competitorSources: number; examples: string[]; score: number }

/** Topics that appear in at least `minDocs` competitor documents and nowhere in the business's own text. */
export function contentGaps(competitor: readonly TextDoc[], own: readonly TextDoc[], opts: { limit?: number; minDocs?: number } = {}): ContentGap[] {
  const minDocs = opts.minDocs ?? 2
  const ownTerms = new Set(own.flatMap((d) => termsOf(d.text)))
  const ownWords = new Set([...ownTerms].flatMap((t) => t.split(' ')))
  const covered = (term: string): boolean => (term.includes(' ') ? term.split(' ').every((w) => ownWords.has(w)) : ownWords.has(term))
  return extractTopics(competitor, { limit: 200, minDocs })
    .filter((t) => !covered(t.term))
    .map((t) => ({ topic: t.term, competitorDocs: t.docCount, competitorSources: t.groups, examples: t.examples, score: t.score }))
    // A single word that only ever appears inside a listed phrase adds nothing ("whitening" next to "teeth whitening").
    .filter((g, _i, all) => g.topic.includes(' ') || !all.some((o) => o.topic.includes(' ') && o.topic.split(' ').includes(g.topic) && o.competitorDocs >= g.competitorDocs))
    .slice(0, opts.limit ?? 12)
}
