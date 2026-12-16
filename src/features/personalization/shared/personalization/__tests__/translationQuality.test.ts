import { describe, expect, it } from 'vitest'
import { checkTranslation, expectedScripts } from '../localAI/translation/translationQuality'

const codes = (src: string, out: string, to: string) => checkTranslation(src, out, to).problems.map((p) => p.code)
const SRC = 'Hello [1], we would love to show you how [2] can help your family this week.'

describe('translation quality check', () => {
  it('accepts a normal translation, with names kept as placeholders', () => {
    expect(checkTranslation(SRC, 'Hola [1], nos encantaría mostrarte cómo [2] puede ayudar a tu familia esta semana.', 'es').ok).toBe(true)
    expect(checkTranslation(SRC, 'مرحباً [1]، يسعدنا أن نريك كيف يمكن لـ [2] مساعدة عائلتك هذا الأسبوع.', 'ar').ok).toBe(true)
    expect(checkTranslation(SRC, 'こんにちは[1]さん、[2]があなたのご家族を今週どのようにお手伝いできるかご紹介したいです。', 'ja').ok).toBe(true)
    expect(checkTranslation(SRC, '你好[1]，我们很乐意向你展示[2]本周如何帮助你的家人。', 'zh').ok).toBe(true)
  })

  it('rejects empty output and the source handed back', () => {
    expect(codes(SRC, '', 'es')).toEqual(['empty'])
    expect(codes('Hello there, how are you doing today?', 'Hello there, how are you doing today?', 'es')).toContain('untranslated')
  })

  it('rejects a decoder loop, in spaced and unspaced scripts', () => {
    expect(codes(SRC, 'Hola Hola Hola Hola Hola Hola Hola Hola', 'es')).toContain('repetition')
    expect(codes(SRC, 'نحن نحن نحن نحن نحن نحن', 'ar')).toContain('repetition')
    expect(codes(SRC, '我们很乐意我们很乐意我们很乐意我们很乐意我们很乐意', 'zh')).toContain('repetition')
    expect(codes(SRC, 'thank you for coming thank you for coming thank you for coming', 'es')).toContain('repetition')
  })

  it('rejects text in the wrong writing system, or left half in English', () => {
    expect(codes(SRC, 'Hello, we would love to show you how it can help your family this week.', 'ar')).toEqual(expect.arrayContaining(['wrong-script']))
    expect(codes(SRC, '我们很乐意向你展示它如何帮助你的家人，并且全年提供 free first visit', 'zh')).toContain('mixed-language')
    expect(codes(SRC, 'We would love 你好 to show you how it can help 家人 your family this week', 'zh')).toContain('wrong-script')
    expect(codes(SRC, '你好，我们很乐意向你展示它本周如何帮助你的家人。', 'es')).toContain('wrong-script')
  })

  it('rejects an output far shorter or longer than the original', () => {
    expect(codes(SRC, 'Hola.', 'es')).toContain('length')
    expect(codes('Short line here for the check ok', 'x '.repeat(400), 'es')).toContain('length')
  })

  it('does not count a restored-name placeholder as left-over English', () => {
    expect(checkTranslation('Hi [1], welcome to [2] today and thank you for visiting us.', 'مرحباً [1]، أهلاً بك في [2] اليوم وشكراً لزيارتك لنا.', 'ar').ok).toBe(true)
  })

  it('knows the writing system of each language', () => {
    expect(expectedScripts('ja')).toEqual(['kana', 'han'])
    expect(expectedScripts('zh-CN')).toEqual(['han'])
    expect(expectedScripts('pt-BR')).toEqual(['latin'])
  })
})

describe('the local engine flags a bad translation instead of shipping it', () => {
  it('returns ok:false with the reason when the model loops', async () => {
    const { LocalTranslationEngine } = await import('../localAI/translation/LocalTranslationEngine')
    const loader = { load: async () => async () => 'Hola Hola Hola Hola Hola Hola Hola Hola' }
    const engine = new LocalTranslationEngine(loader as never, async () => true)
    const r = await engine.translate({ template: 'Hello there, we would love to help your family this week.', profile: null, from: 'en', to: 'es' })
    expect(r.ok).toBe(false)
    expect(r.quality.map((q) => q.code)).toContain('repetition')
  })
  it('stays ok for a clean translation', async () => {
    const { LocalTranslationEngine } = await import('../localAI/translation/LocalTranslationEngine')
    const loader = { load: async () => async () => 'Hola, nos encantaría ayudar a tu familia esta semana.' }
    const engine = new LocalTranslationEngine(loader as never, async () => true)
    const r = await engine.translate({ template: 'Hello there, we would love to help your family this week.', profile: null, from: 'en', to: 'es' })
    expect(r.ok).toBe(true)
    expect(r.quality).toEqual([])
  })
})
