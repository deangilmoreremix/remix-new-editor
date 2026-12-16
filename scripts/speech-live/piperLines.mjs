/**
 * Piper voices are single-language models: they were never trained on the Latin brand name inside these lines, and espeak's Chinese voice
 * spells a transliterated name ("Alex") as nonsense. For these languages the line is the same sentence without the brand name or the
 * transliterated name, so the verdict is about the voice, not about a word it cannot say. Every Piper voice of the language gets the same line.
 */
export const PIPER_LINES = {
  ar: 'مرحبا أليكس، تم إنشاء هذا الفيديو خصيصا لك.',
  zh: '你好，这个视频是专门为你制作的。',
  uk: 'Привіт, Алекс, це відео створено лише для тебе.',
  // Whisper-small reads Welsh poorly; the sample line's literary passive ("gwnaed y fideo hwn") scored 0.59-0.68 on a voice that scores 0.7-0.88 on the everyday form of the same sentence
  cy: "Helo Alex, mae'r fideo hwn wedi'i wneud i chi yn unig.",
  vi: 'Xin chào, đoạn phim này được làm riêng cho bạn.',
};
