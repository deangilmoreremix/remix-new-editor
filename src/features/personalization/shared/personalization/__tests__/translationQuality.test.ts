import { describe, expect, it } from 'vitest'
import { checkTranslation, tidyPunctuation, pairNote } from '../localAI/translation/quality'

const SRC = 'Hi Sarah, welcome to Acme Dental. Schedule your appointment today.'
describe('translation quality', () => {
  it('accepts a normal translation', () => {
    expect(checkTranslation(SRC, 'Hola Sarah, bienvenida a Acme Dental. Programa tu cita hoy.', 'es').ok).toBe(true)
  })
  it('rejects a repeated word (the real zh failure)', () => {
    const r = checkTranslation(SRC, '嗨 嗨 嗨 嗨 嗨 嗨 嗨', 'zh')
    expect(r.ok).toBe(false)
    expect(r.problems.join(' ')).toMatch(/repeated/)
  })
  it('rejects another language mixed in (the real ja failure)', () => {
    const r = checkTranslation(SRC, 'Бұл Бұл Бұл тест Acme Dental', 'ja')
    expect(r.ok).toBe(false)
  })
  it('rejects output in the wrong script and output that is mostly missing', () => {
    expect(checkTranslation(SRC, 'Hello Sarah, welcome', 'ar').ok).toBe(false)
    expect(checkTranslation(SRC, 'Hola', 'es').ok).toBe(false)
  })
  it('ignores protected spans when counting', () => {
    expect(checkTranslation('Visit https://a.example now please today friends', 'Visite https://a.example https://a.example ahora por favor hoy amigos', 'es', ['https://a.example']).ok).toBe(true)
  })
  it('tidies doubled sentence punctuation but keeps an ellipsis', () => {
    expect(tidyPunctuation('Besuchen Sie https://a.example um zu buchen.. Heute..')).toBe('Besuchen Sie https://a.example um zu buchen. Heute.')
    expect(tidyPunctuation('Wait... what')).toBe('Wait... what')
  })
  it('flags pairs nobody has read', () => {
    expect(pairNote('en', 'es')).toBeUndefined()
    expect(pairNote('en', 'ar')).toMatch(/not been read/)
  })
})

describe('translation quality (real failures)', () => {
  it('rejects the real ja garbage and the real stray punctuation', () => {
    expect(checkTranslation(SRC, 'こんにちは T Y » M LAC D J N X H W。 beeg Ni TOP l y s m ne tu MO min f K j Lu sa lu ようこそ', 'ja', ['Acme Dental']).ok).toBe(false)
    expect(checkTranslation(SRC, 'Hallo Sarah, willkommen bei Acme Dental. Planen Sie Ihren Termin heute.????.', 'de').ok).toBe(false)
    expect(checkTranslation(SRC, 'Hola.e. Sarah, bienvenido a Acme Dental. Programa tu cita hoy.', 'es').ok).toBe(false)
  })
})

describe('translation quality (real Arabic failure)', () => {
  it('rejects the real garbled Arabic output but accepts clean target text', () => {
    expect(checkTranslation(SRC, 'أُجِي في: Acme Dental:: زيارة زيارة جدولي موعد تعيينك اليوم', 'ar', ['Acme Dental']).ok).toBe(false)
    expect(checkTranslation(SRC, 'مرحبا سارة، أهلا بك في Acme Dental. حدد موعدك اليوم.', 'ar', ['Acme Dental']).ok).toBe(true)
  })
})
