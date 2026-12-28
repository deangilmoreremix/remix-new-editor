/**
 * Voice models that run through the sherpa-onnx text-to-speech WebAssembly runtime (Apache-2.0) in the browser. Plain data on
 * purpose: the window reads sizes, licences and voices here (to ask the person before anything downloads) without loading any engine
 * code. Every file comes from Hugging Face at a pinned revision; `size` is the exact byte size of that file.
 *
 * A model is a set of files. `shared` files are downloaded once per model; each `profile` (one spoken language, or an accent) adds its
 * own few files (espeak-ng data for that language, lexicons, Chinese dictionaries). Voices are listed in sherpaTtsVoices.js.
 */
const HF = (repo, rev, file) => `https://huggingface.co/${repo}/resolve/${rev}/${file}`;

/** The engine (WebAssembly + glue) served from this app. */
export const SHERPA_TTS_RUNTIME = { base: 'vendor/sherpa-tts/', sizeMB: 13, license: 'Apache-2.0 (sherpa-onnx); espeak-ng phonemiser GPL-3.0-or-later inside the WebAssembly' };

const K_REPO = 'csukuangfj/kokoro-int8-multi-lang-v1_0';
const K_REV = '57adb37fc0e8d4bd430cfc1b8f8c2294945b9af2';
const kf = (name, size) => ({ name, size, url: HF(K_REPO, K_REV, name) });
const es = (name, size) => kf(`espeak-ng-data/${name}`, size);

/** espeak-ng data every voice needs (the same files for every model; fetched from one place so they are downloaded once). */
const ESPEAK_CORE = [es('intonations', 2040), es('phondata', 550424), es('phonindex', 39074), es('phontab', 55796), es('en_dict', 166944)];
const sum = (files) => files.reduce((a, f) => a + f.size, 0);

const ZH_DICT = [
  ['dict/jieba.dict.utf8', 5071204], ['dict/hmm_model.utf8', 519739], ['dict/idf.utf8', 5998717], ['dict/user.dict.utf8', 829194], ['dict/stop_words.utf8', 8974],
  ['dict/pos_dict/char_state_tab.utf8', 327139], ['dict/pos_dict/prob_emit.utf8', 1687686], ['dict/pos_dict/prob_start.utf8', 4347], ['dict/pos_dict/prob_trans.utf8', 124159],
].map(([n, s]) => kf(n, s));

const kokoroProfile = (id, language, label, espeak, files, extra = {}) => ({ id, language, label, espeak, files, ...extra });

/** What each Kokoro profile adds on top of the shared files, and how the engine is told to speak it. */
const KOKORO_PROFILES = [
  kokoroProfile('en-us', 'en', 'English (American)', 'en-us', [es('lang/gmw/en-US', 257)]),
  kokoroProfile('en-gb', 'en', 'English (British)', 'en', [kf('lexicon-gb-en.txt', 6366635), es('lang/gmw/en', 140)], { lexicon: ['lexicon-gb-en.txt'] }),
  kokoroProfile('es', 'es', 'Spanish', 'es', [es('es_dict', 49252), es('lang/roa/es', 63)]),
  kokoroProfile('fr', 'fr', 'French', 'fr', [es('fr_dict', 63727), es('lang/roa/fr', 79)]),
  kokoroProfile('hi', 'hi', 'Hindi', 'hi', [es('hi_dict', 92143), es('lang/inc/hi', 23)]),
  kokoroProfile('it', 'it', 'Italian', 'it', [es('it_dict', 152889), es('lang/roa/it', 109)]),
  kokoroProfile('pt', 'pt', 'Portuguese (Brazil)', 'pt-br', [es('pt_dict', 67817), es('lang/roa/pt-BR', 109)]),
  kokoroProfile('ja', 'ja', 'Japanese', 'ja', [es('ja_dict', 47652), es('lang/jpx/ja', 52)]),
  kokoroProfile('zh', 'zh', 'Chinese (Mandarin)', 'cmn', [kf('lexicon-zh.txt', 2365182), kf('date-zh.fst', 59154), kf('number-zh.fst', 64482), kf('phone-zh.fst', 88630), es('cmn_dict', 1566335), es('lang/sit/cmn', 686), ...ZH_DICT],
    { lexicon: ['lexicon-us-en.txt', 'lexicon-zh.txt'], dictDir: 'dict', ruleFsts: ['date-zh.fst', 'number-zh.fst', 'phone-zh.fst'] }),
];

const L_REPO = 'csukuangfj/vits-piper-lv_LV-aivars-medium';
const L_REV = '5dabfb0558f9b4046598c9d50599e6004a9544c6';

export const SHERPA_TTS_MODELS = [
  {
    id: 'kokoro-multi', type: 'kokoro', label: 'Kokoro multi-language (Sherpa-ONNX, int8)', license: 'Apache-2.0 (Kokoro-82M weights and sherpa-onnx packaging)',
    source: `https://huggingface.co/${K_REPO}/tree/${K_REV}`, sampleRate: 24000,
    shared: [kf('model.int8.onnx', 114202993), kf('voices.bin', 28200960), kf('tokens.txt', 687), kf('lexicon-us-en.txt', 5956885), ...ESPEAK_CORE],
    profiles: KOKORO_PROFILES,
  },
  {
    id: 'piper-lv', type: 'vits', label: 'Piper Latvian "Aivars" (via Sherpa-ONNX)', license: 'CC0 1.0 (voice data), MIT (Piper)',
    source: `https://huggingface.co/${L_REPO}/tree/${L_REV}`, sampleRate: 22050,
    shared: [{ name: 'model.onnx', size: 63511166, url: HF(L_REPO, L_REV, 'lv_LV-aivars-medium.onnx') }, { name: 'tokens.txt', size: 940, url: HF(L_REPO, L_REV, 'tokens.txt') }, ...ESPEAK_CORE],
    profiles: [{ id: 'lv', language: 'lv', label: 'Latvian', espeak: 'lv', files: [es('lv_dict', 66337), es('lang/bat/lv', 229)] }],
  },
];

export const sherpaTtsModel = (id) => SHERPA_TTS_MODELS.find((m) => m.id === id) || null;
export const sherpaTtsProfile = (modelId, profileId) => sherpaTtsModel(modelId)?.profiles.find((p) => p.id === profileId) || null;

/** Exact bytes of the shared files of a model, and of one profile's extra files. */
export const sharedBytes = (model) => sum(model.shared);
export const profileBytes = (profile) => sum(profile.files);
const mb = (bytes) => Math.max(1, Math.round(bytes / 1e6));
export const sharedMB = (model) => mb(sharedBytes(model));
export const profileMB = (profile) => mb(profileBytes(profile));

/** Download size of one voice's model: the shared files plus its profile's files. */
export const voiceModelMB = (modelId, profileId) => {
  const m = sherpaTtsModel(modelId); const p = sherpaTtsProfile(modelId, profileId);
  return m && p ? mb(sharedBytes(m) + profileBytes(p)) : 0;
};

/** The engine config for a model + profile (paths are inside the worker's in-memory file system, under ./m/). */
export function engineConfig(model, profile) {
  const dataDir = './m/espeak-ng-data';
  if (model.type === 'kokoro') {
    const lexicon = (profile.lexicon || ['lexicon-us-en.txt']).map((f) => `./m/${f}`).join(',');
    return {
      offlineTtsModelConfig: {
        offlineTtsKokoroModelConfig: { model: './m/model.int8.onnx', voices: './m/voices.bin', tokens: './m/tokens.txt', dataDir, lexicon, lang: profile.espeak, dictDir: profile.dictDir ? `./m/${profile.dictDir}` : '', lengthScale: 1 },
        numThreads: 1, debug: 0, provider: 'cpu',
      },
      ruleFsts: (profile.ruleFsts || []).map((f) => `./m/${f}`).join(','), maxNumSentences: 1,
    };
  }
  return {
    offlineTtsModelConfig: {
      offlineTtsVitsModelConfig: { model: './m/model.onnx', tokens: './m/tokens.txt', lexicon: '', dataDir, noiseScale: 0.667, noiseScaleW: 0.8, lengthScale: 1 },
      numThreads: 1, debug: 0, provider: 'cpu',
    },
    ruleFsts: '', maxNumSentences: 1,
  };
}

/** Files to download for a model + profile: shared first, then the profile's own. */
export const filesFor = (model, profile) => [...model.shared, ...profile.files];
