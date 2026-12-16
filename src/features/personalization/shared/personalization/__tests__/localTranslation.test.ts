import { describe, it, expect, vi } from 'vitest'
import {
  normalizeQuotes, LocalTranslationEngine, TranslationError, protectVariables, restoreVariables, splitSentences, verifiedPairs, findPair, isEntityVariable, type TranslationLoader,
} from '../localAI/translation/LocalTranslationEngine'
import { profileFromLead } from '../registry/variableRegistry'

const profile = { variables: { ...profileFromLead({ businessName: 'Zed Plumbing', contactName: 'Sam Lee' }).variables, discount: '15%', offer: '15% off this month' } }
const TEMPLATE = 'Hi {{first_name}}, I made this for {{business_name}}. Get {{discount}} off today.'

const loaderWith = (fn: (t: string) => string): { loader: TranslationLoader; load: ReturnType<typeof vi.fn> } => {
  const load = vi.fn(async () => async (t: string) => fn(t))
  return { loader: { load } as unknown as TranslationLoader, load }
}

describe('protectVariables', () => {
  it('swaps names for simple placeholders and resolves amounts inline so they translate as text', () => {
    const p = protectVariables(TEMPLATE, profile)
    expect(p.text).toBe('Hi [1], I made this for [2]. Get 15% off today.')
    expect(p.entities.map((e) => [e.placeholder, e.key, e.value])).toEqual([['[1]', 'firstName', 'Sam'], ['[2]', 'businessName', 'Zed Plumbing']])
    expect(p.text).not.toContain('{{')
  })
  it('reuses one placeholder for a repeated name and counts occurrences', () => {
    const p = protectVariables('{{business_name}} is great. Call {{business_name}}.', profile)
    expect(p.text).toBe('[1] is great. Call [1].')
    expect(p.entities[0].count).toBe(2)
  })
  it('reports missing variables instead of translating a literal brace', () => {
    expect(protectVariables('Hi {{first_name}} from {{city}}', { variables: { firstName: 'Sam' } }).missing).toEqual(['location'])
    // a name with an inline default is still a name: protected from the translator, restored as the default
    const d = protectVariables('Hi {{d first_name "friend"}}', {})
    expect(d.text).toBe('Hi [1]')
    expect(restoreVariables('Hola [1]', d).text).toBe('Hola friend')
  })
  it('classifies names as entities and offers/prices as text', () => {
    expect(isEntityVariable('businessName')).toBe(true)
    expect(isEntityVariable('custom_roof_type')).toBe(true)
    expect(isEntityVariable('discount')).toBe(false)
    expect(isEntityVariable('offer')).toBe(false)
  })
})

describe('restoreVariables', () => {
  const p = protectVariables(TEMPLATE, profile)
  it('puts the names back', () => {
    expect(restoreVariables('Hola [1], hice esto para [2]. Obtén 15% de descuento hoy.', p)).toEqual({ text: 'Hola Sam, hice esto para Zed Plumbing. Obtén 15% de descuento hoy.', ok: true, lost: [] })
  })
  it('flags a lost or duplicated placeholder, naming it', () => {
    const lost = restoreVariables('Hola, hice esto para [2].', p)
    expect(lost.ok).toBe(false)
    expect(lost.lost).toEqual(['firstName (sent 1, got 0)'])
    expect(restoreVariables('[1] [1] [2]', p).lost).toEqual(['firstName (sent 1, got 2)'])
  })
})

describe('LocalTranslationEngine', () => {
  it('translates with names protected and restored, one sentence at a time', async () => {
    const { loader } = loaderWith((t) => t.replace('Hi', 'Hola').replace('I made this for', 'hice esto para').replace('Get 15% off today.', 'Obtén 15% de descuento hoy.'))
    const e = new LocalTranslationEngine(loader)
    const r = await e.translate({ template: TEMPLATE, profile, from: 'en', to: 'es' })
    expect(r.ok).toBe(true)
    expect(r.text).toBe('Hola Sam, hice esto para Zed Plumbing. Obtén 15% de descuento hoy.')
  })
  it('never sends a raw brace or the real name to the translator', async () => {
    const seen: string[] = []
    const { loader } = loaderWith((t) => { seen.push(t); return t })
    await new LocalTranslationEngine(loader).translate({ template: TEMPLATE, profile, from: 'en', to: 'fr' })
    expect(seen.join(' ')).not.toMatch(/\{\{|Sam|Zed/)
  })
  it('flags a translation that lost a name instead of passing it off as good', async () => {
    const { loader } = loaderWith(() => 'Hola, hice esto para [2].')
    const r = await new LocalTranslationEngine(loader).translate({ template: TEMPLATE, profile, from: 'en', to: 'es' })
    expect(r.ok).toBe(false)
    expect(r.lost[0]).toMatch(/firstName/)
  })
  it('refuses pairs that were not verified in a browser, and says so', async () => {
    const { loader, load } = loaderWith((t) => t)
    const e = new LocalTranslationEngine(loader)
    await expect(e.translate({ template: 'Hi', profile, from: 'en', to: 'es' })).resolves.toBeTruthy()
    await expect(e.translate({ template: 'Hi', profile, from: 'es', to: 'fr' as never })).rejects.toMatchObject({ code: 'unsupported-pair' })
    await expect(e.translate({ template: 'Hi', profile, from: 'en', to: 'ja' as never })).rejects.toBeInstanceOf(TranslationError)
    expect(load).toHaveBeenCalledTimes(1)
  })
  it('asks before downloading, loads each model once, and does nothing when declined', async () => {
    const { loader, load } = loaderWith((t) => t)
    const confirm = vi.fn(async () => true)
    const e = new LocalTranslationEngine(loader, confirm)
    await e.translate({ template: 'Hello.', profile, from: 'en', to: 'fr' })
    await e.translate({ template: 'Again.', profile, from: 'en', to: 'fr' })
    expect(confirm).toHaveBeenCalledTimes(1)
    expect(load).toHaveBeenCalledTimes(1)
    const no = loaderWith((t) => t)
    await expect(new LocalTranslationEngine(no.loader, async () => false).translate({ template: 'Hello.', profile, from: 'en', to: 'de' })).rejects.toMatchObject({ code: 'declined' })
    expect(no.load).not.toHaveBeenCalled()
  })
  it('reports missing variables without loading a model', async () => {
    const { loader, load } = loaderWith((t) => t)
    await expect(new LocalTranslationEngine(loader).translate({ template: 'Hi {{first_name}}', profile: {}, from: 'en', to: 'es' })).rejects.toMatchObject({ code: 'missing-variables', detail: ['firstName'] })
    expect(load).not.toHaveBeenCalled()
  })
  it('stops between sentences when cancelled', async () => {
    const c = new AbortController()
    const { loader } = loaderWith((t) => { c.abort(); return t })
    await expect(new LocalTranslationEngine(loader).translate({ template: 'One. Two. Three.', profile, from: 'en', to: 'es', signal: c.signal })).rejects.toMatchObject({ code: 'cancelled' })
  })
  it('adds the attribution the German model licence requires', async () => {
    const { loader } = loaderWith((t) => t)
    const de = await new LocalTranslationEngine(loader).translate({ template: 'Hello.', profile, from: 'en', to: 'de' })
    expect(de.attribution).toMatch(/CC BY 4.0/)
    const es = await new LocalTranslationEngine(loader).translate({ template: 'Hello.', profile, from: 'en', to: 'es' })
    expect(es.attribution).toBeUndefined()
  })
})

describe('typographic quotes', () => {
  it('are straightened before translating (a curly apostrophe made the French model split words)', async () => {
    expect(normalizeQuotes('j’ai créé “cette” vidéo')).toBe("j'ai créé \"cette\" vidéo")
    const seen: string[] = []
    const { loader } = loaderWith((t) => { seen.push(t); return t })
    await new LocalTranslationEngine(loader).translate({ template: 'Bonjour, j’ai créé cette vidéo.', profile, from: 'fr', to: 'en' })
    expect(seen[0]).toBe("Bonjour, j'ai créé cette vidéo.")
  })
})

describe('translation pair registry', () => {
  it('offers only browser-verified pairs and records the licences read from the model cards', () => {
    expect(verifiedPairs().map((p) => `${p.from}-${p.to}`)).toEqual(['en-es', 'en-fr', 'en-de', 'es-en', 'fr-en', 'de-en'])
    expect(findPair('en', 'de')!.license).toEqual({ id: 'cc-by-4.0', attributionRequired: true })
    expect(findPair('en', 'es')!.license.attributionRequired).toBe(false)
  })
  it('splits scripts into sentences', () => {
    expect(splitSentences('Hi there. How are you? Fine!')).toEqual(['Hi there.', 'How are you?', 'Fine!'])
    // a decimal point is not a sentence end
    expect(splitSentences('Only $99.99 today. Save 12.5% now.')).toEqual(['Only $99.99 today.', 'Save 12.5% now.'])
    expect(splitSentences('Version 3.2 is out.')).toEqual(['Version 3.2 is out.'])
  })
})
