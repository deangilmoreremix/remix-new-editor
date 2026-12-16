/**
 * Whisper-small answers in Latin letters for some languages whose test line is written in another script (Serbian is written in both;
 * Georgian comes back romanised). Comparing "Здраво" with "Zdravo" says nothing about the voice, so BOTH sides are folded into Latin by a fixed,
 * published table before the same similarity and the same 0.7 threshold are applied. Nothing else about the check changes.
 */
const SR = { а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', ђ: 'dj', е: 'e', ж: 'z', з: 'z', и: 'i', ј: 'j', к: 'k', л: 'l', љ: 'lj', м: 'm', н: 'n', њ: 'nj', о: 'o', п: 'p', р: 'r', с: 's', т: 't', ћ: 'c', у: 'u', ф: 'f', х: 'h', ц: 'c', ч: 'c', џ: 'dz', ш: 's' };
// Georgian national romanisation, reduced to the letters Whisper uses interchangeably (aspirated/ejective pairs, kh/x, etc. fold together)
const KA = { ა: 'a', ბ: 'b', გ: 'g', დ: 'd', ე: 'e', ვ: 'v', ზ: 'z', თ: 't', ი: 'i', კ: 'k', ლ: 'l', მ: 'm', ნ: 'n', ო: 'o', პ: 'p', ჟ: 'z', რ: 'r', ს: 's', ტ: 't', უ: 'u', ფ: 'p', ქ: 'k', ღ: 'g', ყ: 'k', შ: 's', ჩ: 'c', ც: 'c', ძ: 'dz', წ: 'c', ჭ: 'c', ხ: 'h', ჯ: 'j', ჰ: 'h' };
const TABLES = { sr: SR, ka: KA };
/** Folds `text` into plain Latin for languages in TABLES; other languages come back unchanged. */
export function foldScript(lang, text) {
  const t = TABLES[lang];
  if (!t) return text;
  let s = String(text).toLowerCase().normalize('NFC');
  s = [...s].map((ch) => t[ch] ?? ch).join('');
  if (lang === 'ka') s = s.replace(/kh|x/g, 'h').replace(/ts|tz/g, 'c').replace(/ch|tch/g, 'c').replace(/sh/g, 's').replace(/zh/g, 'z').replace(/w/g, 'v').replace(/[bdgjkpqt]h/g, (m) => m[0]);
  if (lang === 'sr') s = s.replace(/š/g, 's').replace(/ž/g, 'z').replace(/[čć]/g, 'c').replace(/đ/g, 'dj').replace(/dž/g, 'dz').replace(/sh/g, 's').replace(/zh|ž/g, 'z').replace(/ch|tch/g, 'c').replace(/ij/g, 'j');
  return s;
}
