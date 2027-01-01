// Serves the small Kokoro model files of the Timed voice (HeadTTS) from a local cache so repeated runs do not hit huggingface.co's rate limit.
// Same routine as tests/e2e/head-self-hosted-runtime.spec.js; the 92 MB model itself is always downloaded for real.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const MODEL_CACHE = process.env.HEAD_MODEL_CACHE || '/tmp/ss-head-model-cache';
export async function cacheModelFiles(context, note) {
  fs.mkdirSync(MODEL_CACHE, { recursive: true });
  await context.route(/huggingface\.co\/onnx-community\/Kokoro-82M-v1\.0-ONNX/, async (route) => {
    const url = route.request().url();
    if (/\.onnx(\?|$)/.test(url)) return route.continue(); // the 92 MB model goes straight through (a 92 MB route.fulfill closed the browser); only the small files are cached
    const f = path.join(MODEL_CACHE, crypto.createHash('sha1').update(url).digest('hex'));
    const hdr = { 'access-control-allow-origin': '*', 'access-control-expose-headers': '*', 'accept-ranges': 'bytes' };
    const range = route.request().headers().range; // Transformers.js asks for bytes=0-0 first to learn a file's size
    const answer = (body, ctype) => {
      const m = range && /^bytes=(\d*)-(\d*)$/.exec(range);
      if (!m) return route.fulfill({ status: 200, headers: { ...hdr, 'content-type': ctype }, body });
      const a = Number(m[1] || 0); const b = Math.min(body.length - 1, m[2] === '' ? body.length - 1 : Number(m[2]));
      return route.fulfill({ status: 206, headers: { ...hdr, 'content-type': ctype, 'content-range': `bytes ${a}-${b}/${body.length}` }, body: body.subarray(a, b + 1) });
    };
    if (fs.existsSync(f + '.body')) return answer(fs.readFileSync(f + '.body'), JSON.parse(fs.readFileSync(f + '.meta', 'utf8')).ctype);
    let last;
    for (let a = 0; a < 8; a++) {
      const headers = { ...route.request().headers() }; delete headers.range; // always fetch the whole file, then serve the requested part
      const res = await route.fetch({ headers, timeout: 300000 }).catch((e) => { last = e; return null; });
      if (res && res.status() === 200) {
        const body = await res.body(); const ctype = res.headers()['content-type'] || 'application/octet-stream';
        fs.writeFileSync(f + '.meta', JSON.stringify({ url, ctype })); fs.writeFileSync(f + '.body', body);
        return answer(body, ctype);
      }
      if (res) last = new Error(`HTTP ${res.status()}`);
      note('model file not yet available', `${url.split('/').slice(-2).join('/')} ${String(last)} (try ${a + 1})`);
      await new Promise((r) => setTimeout(r, 15000 * (a + 1)));
    }
    return route.abort('failed');
  });
}


/**
 * Serves a Hugging Face model (e.g. the Caption Studio's Whisper) from a local disk cache and retries when huggingface.co answers HTTP 429 to
 * repeated downloads from one address. The bytes are the real files from the real host (fetched once); nothing is replaced or faked.
 */
export async function cacheHfModel(context, note, hostPattern) {
  fs.mkdirSync(MODEL_CACHE, { recursive: true });
  await context.route(hostPattern, async (route) => {
    const req = route.request();
    if (req.method() !== 'GET') return route.continue();
    const url = req.url();
    const f = path.join(MODEL_CACHE, crypto.createHash('sha1').update(url).digest('hex'));
    const hdr = { 'access-control-allow-origin': '*', 'access-control-expose-headers': '*', 'accept-ranges': 'bytes' };
    const range = req.headers().range;
    const answer = (body, ctype) => {
      const m = range && /^bytes=(\d*)-(\d*)$/.exec(range);
      if (!m) return route.fulfill({ status: 200, headers: { ...hdr, 'content-type': ctype }, body });
      const a = Number(m[1] || 0); const b = Math.min(body.length - 1, m[2] === '' ? body.length - 1 : Number(m[2]));
      return route.fulfill({ status: 206, headers: { ...hdr, 'content-type': ctype, 'content-range': `bytes ${a}-${b}/${body.length}` }, body: body.subarray(a, b + 1) });
    };
    if (fs.existsSync(f + '.body')) return answer(fs.readFileSync(f + '.body'), JSON.parse(fs.readFileSync(f + '.meta', 'utf8')).ctype);
    let last;
    for (let a = 0; a < 10; a++) {
      const headers = { ...req.headers() }; delete headers.range;
      const res = await route.fetch({ headers, timeout: 300000 }).catch((e) => { last = e; return null; });
      if (res && res.status() === 200) {
        const body = await res.body(); const ctype = res.headers()['content-type'] || 'application/octet-stream';
        fs.writeFileSync(f + '.meta', JSON.stringify({ url, ctype })); fs.writeFileSync(f + '.body', body);
        return answer(body, ctype);
      }
      if (res && res.status() === 404) return route.fulfill({ status: 404, headers: hdr, body: '' });
      if (res) last = new Error(`HTTP ${res.status()}`);
      note?.('model file not yet available', `${url.split('/').slice(-2).join('/')} ${String(last)} (try ${a + 1})`);
      await new Promise((r) => setTimeout(r, 15000 * (a + 1)));
    }
    return route.abort('failed');
  });
}
