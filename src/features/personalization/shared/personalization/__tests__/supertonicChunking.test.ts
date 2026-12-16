import { describe, expect, it } from 'vitest'
import { chunkText } from '../localAI/speech/providers/supertonicCore'

const letters = (s: string) => s.replace(/[\s]+/gu, '')

describe('Supertonic chunkText never drops text, in any script it speaks', () => {
  const cases: Record<string, string> = {
    // Japanese: no spaces, only full-width marks. Used to lose everything past the first 300 characters.
    ja: '今日は会議があります、その後で資料を確認します。'.repeat(20),
    zh: '今天下午有一个会议，之后我会检查所有的材料。'.repeat(20),
    ko: '오늘 오후에 회의가 있습니다. 그 후에 자료를 확인하겠습니다. '.repeat(12),
    hi: 'आज दोपहर बैठक है। उसके बाद मैं सभी दस्तावेज़ देखूँगा। '.repeat(12),
    ar: 'لدينا اجتماع بعد الظهر؟ بعد ذلك سأراجع جميع المستندات. '.repeat(12),
    en: 'We have a meeting this afternoon. After that I will review every document! '.repeat(10),
    // one very long sentence with no end mark at all and no spaces: hard-cut, still nothing lost
    noMarks: 'あ'.repeat(700),
  }
  for (const [lang, text] of Object.entries(cases)) {
    it(`${lang}: every character comes back, in order, in chunks of at most 300`, () => {
      const parts = chunkText(text)
      expect(parts.length).toBeGreaterThan(1)
      expect(parts.every((p) => p.length <= 300)).toBe(true)
      expect(letters(parts.join(''))).toBe(letters(text))
    })
  }
  it('short text stays one chunk', () => { expect(chunkText('Hello Anna.')).toEqual(['Hello Anna.']) })
})
