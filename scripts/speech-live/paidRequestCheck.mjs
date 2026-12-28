// The "no paid speech API was contacted" check, as a pure function so it can be tested (including a negative control) and so
// the real-browser specs can run it on the requests they captured DURING speech generation, in the same test.
// A run that captured nothing is a failure: an empty list proves nothing.
export const PAID_HOST = /(^|\.)(elevenlabs\.io|api\.openai\.com|api\.minimax\.io|api\.minimaxi\.com|minimax\.io|minimaxi\.com|texttospeech\.googleapis\.com|speech\.platform\.bing\.com|[a-z0-9-]+\.tts\.speech\.microsoft\.com|polly\.[a-z0-9-]+\.amazonaws\.com|api\.muapi\.ai|api\.beam\.cloud|beam\.cloud)$/i;
export const PAID_PATH = /\/api\/(agent-audio|api\/v1\/|personalization\/(image-edit|image-smart-edit|image-analyze|recast))|\/v1\/(audio\/speech|text-to-speech)|\/api\/[^?]*(tts|text-to-speech|elevenlabs|minimax)/i;
// model hosts: they serve model files only, so a file name there that contains "tts" (Supertonic's onnx/tts.json, now reached through huggingface.co/api/resolve-cache/...) is not a speech API
export const MODEL_HOST = /(^|\.)(huggingface\.co|hf\.co)$/i;
// hosts a free, in-browser speech run may talk to: the app itself, the model host and its CDN, script/font CDNs
export const FREE_HOST = /^(127\.0\.0\.1|localhost)(:\d+)?$|(^|\.)huggingface\.co$|(^|\.)hf\.co$|^cdn\.jsdelivr\.net$|^fonts\.(googleapis|gstatic)\.com$|^clerk\.example\.com$/i;

/** @param {string[]} urls every request URL captured during the generation (data: and blob: are ignored) */
export function checkRequests(urls, { freeHost = FREE_HOST, extraAllowedHost = null } = {}) {
  const seen = [];
  for (const u of urls) { if (/^(data|blob):/i.test(u)) continue; try { seen.push(new URL(u)); } catch { /* not a URL */ } }
  const paid = seen.filter((u) => PAID_HOST.test(u.hostname) || (PAID_PATH.test(u.pathname) && !/^\/(src|node_modules)\//.test(u.pathname) && !MODEL_HOST.test(u.hostname))).map((u) => u.host + u.pathname);
  const unknownHosts = [...new Set(seen.filter((u) => !freeHost.test(u.host) && !(extraAllowedHost && extraAllowedHost.test(u.host))).map((u) => u.host))];
  return { total: seen.length, hosts: [...new Set(seen.map((u) => u.host))].sort(), paid, unknownHosts, ok: seen.length > 0 && paid.length === 0 && unknownHosts.length === 0 };
}

/** Throws unless at least one request was captured and none was paid or to a host outside the allow-list. Returns the summary. */
export function assertNoPaidRequests(urls, opts = {}) {
  const r = checkRequests(urls, opts);
  if (r.total === 0) throw new Error('No requests were captured during speech generation, so "no paid API was contacted" is unproven (the capture was not running in the same test as the generation).');
  if (r.paid.length) throw new Error(`Paid speech request(s) were made: ${r.paid.join(', ')}`);
  if (opts.strictHosts !== false && r.unknownHosts.length) throw new Error(`Request(s) to hosts outside the free allow-list: ${r.unknownHosts.join(', ')}`);
  return r;
}
