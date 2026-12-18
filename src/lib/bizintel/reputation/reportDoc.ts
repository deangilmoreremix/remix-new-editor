/**
 * A small, printable report shape shared by the reputation and content outputs.
 * Every report carries a label so a reader never mistakes a suggestion or an indicative score for a fact.
 */
export interface ReportQuote {
  text: string
  /** Where the words came from, e.g. "imported review" or the site address. Never invented. */
  source?: string
  author?: string
}

export interface ReportSection {
  heading: string
  paragraphs?: string[]
  bullets?: string[]
  quotes?: ReportQuote[]
}

export interface ReportDoc {
  id: string
  title: string
  /** "Indicative" for measured findings, "Suggestions" for generated plans. */
  label: 'Indicative' | 'Suggestions' | 'Template'
  sections: ReportSection[]
  footnotes: string[]
}

export function reportToMarkdown(doc: ReportDoc): string {
  const out: string[] = [`# ${doc.title}`, `_${doc.label}: ${doc.footnotes[0] ?? ''}_`.replace(/: _$/, '_'), '']
  for (const s of doc.sections) {
    out.push(`## ${s.heading}`)
    for (const p of s.paragraphs ?? []) out.push(p, '')
    for (const b of s.bullets ?? []) out.push(`- ${b}`)
    if (s.bullets?.length) out.push('')
    for (const q of s.quotes ?? []) out.push(`> “${q.text}”${q.author || q.source ? ` (${[q.author, q.source].filter(Boolean).join(', ')})` : ''}`, '')
  }
  if (doc.footnotes.length > 1) out.push('---', ...doc.footnotes.slice(1).map((f) => `- ${f}`))
  return out.join('\n').trim() + '\n'
}
