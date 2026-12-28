/**
 * The free "Sherpa-ONNX" voices of Smart Speech: Kokoro multi-language (54 voices, 9 accents and languages) and one Piper voice that
 * runs through the same WebAssembly engine. Plain data and small functions; no engine code is loaded here.
 *
 * Voice ids are `<model>/<name>`, for example `kokoro-multi/ef_dora`. A voice speaks exactly one language; the language, the model
 * and the profile (which espeak data and lexicons it needs) all come from the id. Voices that the verification run
 * (scripts/speech-live/voiceMatrix.mjs) could not hear back are turned off through speechVoiceStatus.js; a language none of whose
 * voices is on is not offered.
 */
import { VOICE_STATUS } from './speechVoiceStatus.js';
import { SHERPA_TTS_MODELS, sherpaTtsModel, sherpaTtsProfile, voiceModelMB } from './sherpaTtsModels.js';

// Speaker ids are the order inside voices.bin (read from the model's own metadata: 0->af_alloy ... 53->em_santa).
const KOKORO_NAMES = ['af_alloy', 'af_aoede', 'af_bella', 'af_heart', 'af_jessica', 'af_kore', 'af_nicole', 'af_nova', 'af_river', 'af_sarah', 'af_sky', 'am_adam', 'am_echo', 'am_eric', 'am_fenrir', 'am_liam', 'am_michael', 'am_onyx', 'am_puck', 'am_santa',
  'bf_alice', 'bf_emma', 'bf_isabella', 'bf_lily', 'bm_daniel', 'bm_fable', 'bm_george', 'bm_lewis', 'ef_dora', 'em_alex', 'ff_siwis', 'hf_alpha', 'hf_beta', 'hm_omega', 'hm_psi', 'if_sara', 'im_nicola',
  'jf_alpha', 'jf_gongitsune', 'jf_nezumi', 'jf_tebukuro', 'jm_kumo', 'pf_dora', 'pm_alex', 'pm_santa', 'zf_xiaobei', 'zf_xiaoni', 'zf_xiaoxiao', 'zf_xiaoyi', 'zm_yunjian', 'zm_yunxi', 'zm_yunxia', 'zm_yunyang', 'em_santa'];
const PROFILE_OF = { a: 'en-us', b: 'en-gb', e: 'es', f: 'fr', h: 'hi', i: 'it', j: 'ja', p: 'pt', z: 'zh' };
const cap = (s) => s[0].toUpperCase() + s.slice(1);

/** [id, label, language, model, profile, speakerId, gender, locale] */
export const SHERPA_VOICE_ROWS = [
  ...KOKORO_NAMES.map((n, sid) => {
    const profile = PROFILE_OF[n[0]];
    const p = sherpaTtsProfile('kokoro-multi', profile);
    const gender = n[1] === 'f' ? 'female' : 'male';
    return [`kokoro-multi/${n}`, `${cap(n.slice(3))} — ${p.label} ${gender} (Kokoro via Sherpa-ONNX)`, p.language, 'kokoro-multi', profile, sid, gender, profile];
  }),
  ['piper-lv/lv_LV-aivars-medium', 'Aivars — Latvian male (Piper via Sherpa-ONNX)', 'lv', 'piper-lv', 'lv', 0, 'male', 'lv_LV'],
];

const ROW = new Map(SHERPA_VOICE_ROWS.map((r) => [r[0], r]));
const off = (id) => !!VOICE_STATUS?.disabled?.[`sherpa:${id}`];

export const SHERPA_VOICES = SHERPA_VOICE_ROWS.map(([id, label]) => [id, label]);

const LANGUAGE_NAMES = { en: 'English', es: 'Spanish', fr: 'French', hi: 'Hindi', it: 'Italian', pt: 'Portuguese', ja: 'Japanese', zh: 'Chinese', lv: 'Latvian' };
/** [code, name] of every language that has at least one voice that is on. */
export const SHERPA_LANGUAGES = Object.keys(LANGUAGE_NAMES).filter((c) => SHERPA_VOICE_ROWS.some((r) => r[2] === c && !off(r[0]))).map((c) => [c, LANGUAGE_NAMES[c]]);

/** { id, language, model, profile, sid, gender, locale } of a voice id, or null. */
export function sherpaVoiceInfo(id) {
  const r = ROW.get(id);
  return r ? { id, language: r[2], model: r[3], profile: r[4], sid: r[5], gender: r[6], locale: r[7] } : null;
}
export const sherpaLanguageOf = (id) => ROW.get(id)?.[2] || '';

export const SHERPA_DEFAULT_VOICE = 'kokoro-multi/af_heart';
export const SHERPA_MODEL_MB = Math.max(...SHERPA_TTS_MODELS.flatMap((m) => m.profiles.map((p) => voiceModelMB(m.id, p.id))));
/** Download size (MB) of the model one voice needs: the shared files plus that language's files. */
export const sherpaVoiceMB = (id) => { const v = sherpaVoiceInfo(id); return v ? voiceModelMB(v.model, v.profile) : SHERPA_MODEL_MB; };

/** localStorage keys that record the person's yes: one for the model's shared files, one for the language's files. */
export const sherpaConsentKeys = (id) => {
  const v = sherpaVoiceInfo(id);
  return v ? { shared: `remix.smartSpeech.sherpaOk:${v.model}`, profile: `remix.smartSpeech.sherpaOk:${v.model}:${v.profile}` } : null;
};
export function sherpaDownloaded(id, storage = globalThis.localStorage) {
  const k = sherpaConsentKeys(id);
  if (!k) return false;
  try { return storage?.getItem(k.shared) === '1' && storage?.getItem(k.profile) === '1'; } catch { return false; }
}

export { sherpaTtsModel };
