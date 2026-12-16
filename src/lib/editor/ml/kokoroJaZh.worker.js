/* global CompressionStream */
/**
 * Text front end for the Japanese and Mandarin Kokoro voices, in its own worker. Turns text into the phoneme string Kokoro v1.0 expects (see
 * kokoroJaFrontend.js / kokoroZhFrontend.js). Its dictionaries are never loaded until a Japanese or Mandarin voice is used, and the page asks first:
 *   ja: kuromoji dictionary (IPADIC, 17.7 MB gzip) + misaki word list (0.5 MB) -> kuromoji (Apache-2.0)
 *   zh: jieba word splitter (4.0 MB wasm) + pinyin-pro lookup (about 1 MB) -> jieba-wasm and pinyin-pro (MIT)
 *
 * in:  { id, task: 'phonemize', input: { text, lang: 'ja' | 'zh' } } | { id, task: 'preload', input: { lang } }
 * out: { id, type: 'progress', progress } | { id, type: 'done', result: { chunks: phoneme strings, each short enough for one Kokoro run } } | { id, type: 'error', message }
 */
import { jaToPhonemes, fromKuromoji, phonemeChunks } from './kokoroJaFrontend.js';
import { zhToPhonemes } from './kokoroZhFrontend.js';

// The dictionary files are separate assets (fetched only here, after consent). kuromoji asks for `<dicPath>/<file>`; those requests are answered from the assets.
const dictUrls = import.meta.glob('../../../../node_modules/@sglkc/kuromoji/dict/*.dat.gz', { query: '?url', import: 'default', eager: true });
const DICT_PREFIX = 'https://kokoro-ja-dict.invalid/';
const wordsUrl = new URL('./kokoroJaWords.txt', import.meta.url).href;
let seenBytes = 0;
let totalBytes = 0;
let reportId = 0;

const realFetch = globalThis.fetch.bind(globalThis);
globalThis.fetch = async (input, init) => {
  const url = typeof input === 'string' ? input : input?.url;
  // kuromoji joins the path with '/' and collapses repeated slashes, so 'https://host/' arrives as 'https:/host/'.
  const m = typeof url === 'string' && url.match(/^https:\/{1,2}kokoro-ja-dict\.invalid\/(.+)$/);
  if (!m) return realFetch(input, init);
  const file = m[1];
  const asset = Object.entries(dictUrls).find(([k]) => k.endsWith(`/${file}`))?.[1];
  if (!asset) return new Response(null, { status: 404, statusText: `dictionary file ${file} not found` });
  const res = await realFetch(new URL(asset, self.location.href).href);
  if (!res.ok || !res.body) return res;
  const reader = res.body.getReader();
  const parts = [];
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    seenBytes += value.length;
    if (totalBytes) self.postMessage({ id: reportId, type: 'progress', stage: 'download', model: 'kokoro-ja', progress: Math.min(1, seenBytes / totalBytes) });
  }
  let bytes = new Uint8Array(parts.reduce((n, x) => n + x.length, 0));
  let at = 0;
  for (const x of parts) { bytes.set(x, at); at += x.length; }
  // Some servers (the Vite dev server) send .gz files with Content-Encoding: gzip, so the browser already unpacked them while kuromoji
  // unpacks them again. kuromoji needs the gzip bytes, so pack them again when the magic bytes are gone.
  if (!(bytes[0] === 0x1f && bytes[1] === 0x8b)) bytes = new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer());
  return new Response(bytes, { status: 200 });
};

let jaPromise = null;
function loadJa(id) {
  jaPromise ??= (async () => {
    reportId = id; seenBytes = 0; totalBytes = 18_700_000; // 17.7 MB dictionary + 0.5 MB word list
    const { default: kuromoji } = await import('@sglkc/kuromoji');
    const tokenizer = await new Promise((res, rej) => kuromoji.builder({ dicPath: DICT_PREFIX }).build((e, t) => (e ? rej(e) : res(t))));
    const words = new Set((await (await realFetch(wordsUrl)).text()).split('\n').filter(Boolean));
    return { tokenizer, words };
  })();
  jaPromise.catch(() => { jaPromise = null; });
  return jaPromise;
}

let zhPromise = null;
function loadZh(id) {
  zhPromise ??= (async () => {
    const [{ default: init, cut }, { pinyin }, { default: wasmUrl }] = await Promise.all([
      import('../../../../node_modules/jieba-wasm/pkg/web/jieba_rs_wasm.js'),
      import('pinyin-pro'),
      import('../../../../node_modules/jieba-wasm/pkg/web/jieba_rs_wasm_bg.wasm?url'),
    ]);
    self.postMessage({ id, type: 'progress', stage: 'download', model: 'kokoro-zh', progress: 0.1 });
    await init({ module_or_path: new URL(wasmUrl, self.location.href).href });
    self.postMessage({ id, type: 'progress', stage: 'download', model: 'kokoro-zh', progress: 1 });
    return { cut, pinyin };
  })();
  zhPromise.catch(() => { zhPromise = null; });
  return zhPromise;
}

self.onmessage = async ({ data }) => {
  const { id, task, input = {} } = data || {};
  if (!id) return;
  try {
    const lang = input.lang;
    if (lang !== 'ja' && lang !== 'zh') throw new Error(`Unknown language: ${lang}`);
    if (task !== 'phonemize' && task !== 'preload') throw new Error(`Unknown task: ${task}`);
    const text = String(input.text || '').trim();
    if (task === 'phonemize' && !text) throw new Error('Nothing to say');
    let chunks = [];
    if (lang === 'ja') {
      const { tokenizer, words } = await loadJa(id);
      if (task === 'phonemize') chunks = phonemeChunks(text, (t) => jaToPhonemes(t, (s) => fromKuromoji(tokenizer.tokenize(s)), words));
    } else {
      const { cut, pinyin } = await loadZh(id);
      if (task === 'phonemize') chunks = phonemeChunks(text, (t) => zhToPhonemes(t, { segment: (s) => cut(s, true), syllables: (s) => pinyin(s, { toneType: 'num', type: 'array', v: true, toneSandhi: false, nonZh: 'removed' }) }));
    }
    if (task === 'phonemize' && !chunks.length) throw new Error('This text has nothing the voice can read in this language.');
    self.postMessage({ id, type: 'done', result: { chunks } });
  } catch (err) {
    self.postMessage({ id, type: 'error', message: String(err?.message || err) });
  }
};
