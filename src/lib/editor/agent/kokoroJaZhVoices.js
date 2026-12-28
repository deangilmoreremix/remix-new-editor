/**
 * Static data for the Japanese and Mandarin Kokoro voices (see kokoroJaZh.js): voice list, languages, download sizes, test lines.
 * No imports, so the voice registry can load it without pulling any worker code.
 */
/** [id, label] in the Local voice list's own format. */
export const KOKORO_JA_VOICES = [
  ['jf_alpha', 'Alpha — Japanese female'],
  ['jf_gongitsune', 'Gongitsune — Japanese female'],
  ['jf_nezumi', 'Nezumi — Japanese female'],
  ['jf_tebukuro', 'Tebukuro — Japanese female'],
  ['jm_kumo', 'Kumo — Japanese male'],
];
export const KOKORO_ZH_VOICES = [
  ['zf_xiaobei', 'Xiaobei — Mandarin female'],
  ['zf_xiaoni', 'Xiaoni — Mandarin female'],
  ['zf_xiaoxiao', 'Xiaoxiao — Mandarin female'],
  ['zf_xiaoyi', 'Xiaoyi — Mandarin female'],
  ['zm_yunjian', 'Yunjian — Mandarin male'],
  ['zm_yunxi', 'Yunxi — Mandarin male'],
  ['zm_yunxia', 'Yunxia — Mandarin male'],
  ['zm_yunyang', 'Yunyang — Mandarin male'],
];
export const KOKORO_JAZH_VOICES = [...KOKORO_JA_VOICES, ...KOKORO_ZH_VOICES];
export const KOKORO_JAZH_LANGUAGES = [['ja', 'Japanese'], ['zh', 'Chinese (Mandarin)']];

/** 'ja' | 'zh' for a Japanese / Mandarin Kokoro voice id, else null. */
export const kokoroJaZhLang = (voice) => ({ j: 'ja', z: 'zh' }[String(voice || '')[0]] || null);

/** One-time download of each front end, asked before it starts (MB, rounded up). The 93 MB Kokoro voice model is shared with every other Local voice. */
export const JAZH_DOWNLOAD = {
  ja: { mb: 19, what: 'Japanese text dictionary (kuromoji IPADIC, Apache-2.0, 17.7 MB) and word list (0.5 MB)' },
  zh: { mb: 5, what: 'Mandarin word splitter (jieba, MIT, 4.0 MB) and pinyin table (pinyin-pro, MIT, about 1 MB)' },
};
export const JAZH_FLAG = (lang) => `remix.smartSpeech.kokoroJaZhOk.${lang}`;

/** Fixed lines the voice matrix and the connection test speak: natural, with a name and a number. */
export const JAZH_TEST_LINES = {
  ja: 'こんにちは、田中さん。今日は3時に東京駅で会いましょう。',
  zh: '你好，王明。今天下午3点，我们在北京火车站见面。',
};
