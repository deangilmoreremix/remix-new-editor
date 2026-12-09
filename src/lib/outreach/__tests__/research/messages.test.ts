import { afterEach, describe, expect, it } from 'vitest'
import { INTRO_EMAIL, leaveOutUnknown, prepareDrafts, draftCounts } from '../../research/messages.js'
import { SCRIPT_TEMPLATES, suggestScriptId, buildText } from '../../research/personalize.js'
import { defaultDraft, registerTokenSource, speakRequest, tokensIn, fillTemplate, contactValues } from '../../draft.js'

afterEach(() => registerTokenSource(null))
const contacts = [
  { id: 'a', firstName: 'Ann', lastName: '', email: 'ann@acme.example', company: 'Acme', website: '' },
  { id: 'b', firstName: 'Bo', lastName: '', email: '', company: 'Stay', website: '' },
]

describe('introduction email and the preview of all messages (VO-C06, C08)', () => {
  it('leaves out a line whose detail is unknown instead of guessing, and keeps the link line', () => {
    const r = leaveOutUnknown(INTRO_EMAIL.body, { firstname: 'Ann', company: 'Acme', industry: '', city: 'Leeds' })
    expect(r.text).toMatch(/Hi \{\{firstName\}\}/); expect(r.text).toMatch(/\{\{link\}\}/); expect(r.text).not.toMatch(/industry/)
    expect(r.dropped).toEqual([{ line: 'I work with {{industry}} businesses in {{city}}.', missing: ['industry'] }])
    expect(r.text).not.toMatch(/\n{3,}/)
  })
  it('prepares one draft per prospect, says who is not ready and why, and sends nothing', () => {
    const d = defaultDraft() as never as { contacts: unknown[]; email: object }; d.contacts = contacts
    const rows = prepareDrafts({ draft: d as never, template: INTRO_EMAIL, linkFor: (c: { id: string }) => (c.id === 'a' ? 'https://smartvid.app/v/x?c=a' : '') })
    expect(rows).toHaveLength(2)
    expect(rows[0].ready).toBe(true); expect(rows[0].subject).toBe('A quick video for Acme'); expect(rows[0].text).toMatch(/https:\/\/smartvid\.app\/v\/x\?c=a/); expect(rows[0].text).not.toMatch(/\{\{/)
    expect(rows[1].ready).toBe(false); expect(rows[1].problems).toEqual(['no email address', 'no link yet'])
    expect(rows[0].dropped.length).toBe(1) // no industry or city approved for Acme
    expect(draftCounts(rows)).toEqual({ total: 2, ready: 1, withLeftOut: 2, blocked: 1 })
  })
  it('an approved industry and city fill the introduction for that prospect only', () => {
    registerTokenSource((c: { id: string }) => (c.id === 'a' ? { industry: 'plumbing', city: 'Leeds' } : {}))
    const d = defaultDraft() as never as { contacts: unknown[] }; d.contacts = contacts
    const rows = prepareDrafts({ draft: d as never, template: INTRO_EMAIL, linkFor: () => 'https://smartvid.app/v/x' })
    expect(rows[0].text).toMatch(/I work with plumbing businesses in Leeds\./); expect(rows[0].dropped).toEqual([])
    expect(rows[1].text).not.toMatch(/plumbing/); expect(rows[1].dropped).toHaveLength(1)
  })
})

describe('industry scripts (VO-S05)', () => {
  it('suggests a reviewed script from an industry you approved, and nothing from guesses', () => {
    expect(suggestScriptId('Plumbing and heating')).toBe('trades'); expect(suggestScriptId('Italian restaurant')).toBe('food'); expect(suggestScriptId('Estate agent')).toBe('property')
    expect(suggestScriptId('Dental clinic')).toBe('health'); expect(suggestScriptId('Hair salon')).toBe('beauty'); expect(suggestScriptId('')).toBe(''); expect(suggestScriptId('Space tourism')).toBe('')
    for (const id of ['trades', 'food', 'property', 'professional', 'health', 'retail', 'fitness', 'beauty', 'auto', 'education']) {
      const t = SCRIPT_TEMPLATES[id as keyof typeof SCRIPT_TEMPLATES]; expect(t, id).toBeTruthy(); expect(t.text).toMatch(/\{\{firstName\}\}.*\{\{company\}\}/)
      expect(t.text).not.toMatch(/guarantee|best|#1|results|%/i) // no claims about the recipient or about results
    }
  })
  it('a script that needs a missing city leaves that sentence out', () => {
    const r = buildText(SCRIPT_TEMPLATES.trades.text, contacts[0] as never, undefined as never, {})
    expect(r.text).toMatch(/I made this short video for Acme\./); expect(r.text).not.toMatch(/\{\{|homeowners in/)
  })
})

describe('voiceover variables (VO-S09)', () => {
  it('the spoken greeting is filled with the same approved details as the written text, and a missing one uses your fallback', () => {
    registerTokenSource((c: { id: string }) => (c.id === 'a' ? { city: 'Leeds' } : {}))
    const tpl = 'Hi {{firstName}}, I made this for {{company}} in {{city}}.'
    const say = (c: (typeof contacts)[number]) => fillTemplate(tpl, contactValues(c), { city: 'your area' })
    expect(say(contacts[0])).toBe('Hi Ann, I made this for Acme in Leeds.'); expect(say(contacts[1])).toBe('Hi Bo, I made this for Stay in your area.')
    const d = defaultDraft() as never
    const req = speakRequest(d, say(contacts[0])); expect(req.text).toBe('Hi Ann, I made this for Acme in Leeds.'); expect(req.provider).toBe('minimax')
    expect(tokensIn(tpl)).toEqual(['firstname', 'company', 'city'])
  })
})
