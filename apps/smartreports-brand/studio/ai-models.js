// The models the optional Browser AI page may load, and the places it may load them from. Nothing is downloaded unless a person asks for it, and nothing
// outside this list can be asked for: a model is usable only if (1) its licence is one of PERMISSIVE, (2) the operator has named a host to load it from, and
// (3) for text generation, the operator has also given the model's compiled library address (WebLLM needs one and we do not pick a host for it).
//
// Licences were read on 2026-12-28 from the Hugging Face model cards (the API's cardData.license) of each model's BASE model. The converted browser copies
// (Xenova/..., mlc-ai/...) carry no licence field of their own, so that is stated in `note`; the operator should confirm that a converted copy they host
// matches. Facts here are not guesses, but a licence can change: re-read the card before enabling a model for a customer-facing product.
export const PERMISSIVE = Object.freeze(['Apache-2.0', 'MIT', 'BSD-2-Clause', 'BSD-3-Clause']);
const HEX40 = /^[a-f0-9]{40}$/;
const REPO = /^[A-Za-z0-9][A-Za-z0-9._-]{0,60}\/[A-Za-z0-9][A-Za-z0-9._-]{0,100}$/;
const NOTE_CONVERTED = 'The converted copy’s own card has no licence field; the licence is the base model’s card.';

export const BUILT_IN = Object.freeze([
  {
    id: 'sentiment-distilbert-sst2', task: 'sentiment', engine: 'transformers', repo: 'Xenova/distilbert-base-uncased-finetuned-sst-2-english',
    revision: '0b6928efcb76139cae2c6881d49cda67fe119f42', dtype: 'q8', licence: 'Apache-2.0', downloadMB: 69,
    label: 'DistilBERT sentiment (English, quantised)', files: ['onnx/model_quantized.onnx', 'tokenizer.json', 'tokenizer_config.json', 'config.json'],
    licenceSource: { repo: 'distilbert/distilbert-base-uncased-finetuned-sst-2-english', revision: '714eb0fa89d2f80546fda750413ed43d93601a13', url: 'https://huggingface.co/distilbert/distilbert-base-uncased-finetuned-sst-2-english' },
    note: NOTE_CONVERTED, verifiedOn: '2026-12-28', verifiedBy: 'model card read by the developer',
  },
  {
    id: 'llm-qwen25-05b', task: 'generate', engine: 'webllm', repo: 'mlc-ai/Qwen2.5-0.5B-Instruct-q4f16_1-MLC',
    revision: '32ff081fe7e4dfe4ffb167b94c66fdf11e02b8ad', licence: 'Apache-2.0', downloadMB: 290, lib: null,
    label: 'Qwen2.5 0.5B Instruct (browser, 4-bit)', files: ['mlc-chat-config.json', 'ndarray-cache.json', 'params_shard_*.bin', 'tokenizer.json'],
    licenceSource: { repo: 'Qwen/Qwen2.5-0.5B-Instruct', revision: '7ae557604adf67be50417f59c2c2f167def9a775', url: 'https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct' },
    note: NOTE_CONVERTED, verifiedOn: '2026-12-28', verifiedBy: 'model card read by the developer',
  },
  {
    id: 'llm-smollm2-360m', task: 'generate', engine: 'webllm', repo: 'mlc-ai/SmolLM2-360M-Instruct-q4f16_1-MLC',
    revision: '3a622fd89e0216e8bb10c410c007c786baa8a033', licence: 'Apache-2.0', downloadMB: 207, lib: null,
    label: 'SmolLM2 360M Instruct (browser, 4-bit)', files: ['mlc-chat-config.json', 'ndarray-cache.json', 'params_shard_*.bin', 'tokenizer.json'],
    licenceSource: { repo: 'HuggingFaceTB/SmolLM2-360M-Instruct', revision: 'a10cc1512eabd3dde888204e902eca88bddb4951', url: 'https://huggingface.co/HuggingFaceTB/SmolLM2-360M-Instruct' },
    note: NOTE_CONVERTED, verifiedOn: '2026-12-28', verifiedBy: 'model card read by the developer',
  },
]);

/**
 * BROWSER_AI_MODEL_HOST: one to four https sources, space or comma separated. The FIRST must be a plain origin: it is where models are downloaded from. Further entries may
 * be a plain origin or a single leading wildcard such as https://*.hf.co; they exist because a host can redirect a download to a CDN on another name (Hugging Face does),
 * and the page's content-security policy has to allow that name too. No paths, credentials or other wildcards. Default: none, which keeps Browser AI off.
 */
export function parseHosts(value) {
  const hosts = []; const problems = [];
  for (const raw of String(value || '').split(/[\s,]+/).filter(Boolean)) {
    const wild = /^https:\/\/\*\.[^*/]+$/.test(raw);
    let u;
    try { u = new URL(wild ? raw.replace('*.', '') : raw); } catch { problems.push(`${raw.slice(0, 60)} is not an address`); continue; }
    if (u.protocol !== 'https:' || u.username || u.password || u.search || u.hash || (u.pathname !== '/' && u.pathname !== '') || (!wild && /[*]/.test(raw))) { problems.push(`${raw.slice(0, 60)} must be a plain https origin or https://*.name`); continue; }
    if (wild && u.hostname.split('.').length < 2) { problems.push(`${raw.slice(0, 60)} is too broad`); continue; }
    const src = wild ? `https://*.${u.hostname}` : u.origin;
    if (hosts.length === 0 && wild) { problems.push('the first host must be a plain origin: models are downloaded from it'); continue; }
    if (!hosts.includes(src) && hosts.length < 4) hosts.push(src);
  }
  return { hosts, base: hosts.find((h) => !h.includes('*')) || null, problems };
}

/** Whether an address is on one of the sources parseHosts returned. */
export function hostAllowed(hosts, url) {
  let u; try { u = new URL(url); } catch { return false; }
  if (u.protocol !== 'https:' || u.username || u.password) return false;
  return hosts.some((h) => (h.includes('*.') ? u.hostname.endsWith(h.slice(h.indexOf('*.') + 1)) : h === u.origin));
}

/**
 * BROWSER_AI_MODELS: a JSON array the operator may set. An entry with the id of a built-in only supplies `lib` (the compiled model library address WebLLM needs, on a host
 * in BROWSER_AI_MODEL_HOST) and may set `enabled:false`. An entry with a new id must be complete and its licence must be in PERMISSIVE; its licence is then the operator's
 * statement, recorded as such. Anything else is refused and reported, never loaded.
 */
export function parseOperatorModels(json) {
  if (!json) return { entries: [], problems: [] };
  let arr; try { arr = JSON.parse(json); } catch { return { entries: [], problems: ['BROWSER_AI_MODELS is not valid JSON'] }; }
  if (!Array.isArray(arr)) return { entries: [], problems: ['BROWSER_AI_MODELS must be a JSON array'] };
  const entries = []; const problems = [];
  for (const e of arr.slice(0, 10)) {
    if (!e || typeof e !== 'object' || typeof e.id !== 'string' || !/^[a-z0-9][a-z0-9-]{1,40}$/.test(e.id)) { problems.push('an entry has no valid id'); continue; }
    const builtin = BUILT_IN.find((b) => b.id === e.id);
    if (builtin) { entries.push({ id: e.id, lib: typeof e.lib === 'string' ? e.lib : undefined, enabled: e.enabled !== false }); continue; }
    const bad = (why) => problems.push(`${e.id}: ${why}`);
    if (!['sentiment', 'generate'].includes(e.task) || !['transformers', 'webllm'].includes(e.engine) || (e.task === 'sentiment') !== (e.engine === 'transformers')) { bad('task and engine must be sentiment/transformers or generate/webllm'); continue; }
    if (!REPO.test(e.repo || '')) { bad('repo is not owner/name'); continue; }
    if (!HEX40.test(e.revision || '')) { bad('revision must be a 40-character commit id'); continue; }
    if (!PERMISSIVE.includes(e.licence)) { bad(`licence must be one of ${PERMISSIVE.join(', ')}`); continue; }
    if (!Number.isFinite(e.downloadMB) || e.downloadMB < 1 || e.downloadMB > 4000) { bad('downloadMB must be a number from 1 to 4000'); continue; }
    entries.push({
      id: e.id, task: e.task, engine: e.engine, repo: e.repo, revision: e.revision, licence: e.licence, downloadMB: Math.round(e.downloadMB), dtype: e.engine === 'transformers' ? (typeof e.dtype === 'string' && /^[a-z0-9]{2,8}$/.test(e.dtype) ? e.dtype : 'q8') : undefined,
      lib: typeof e.lib === 'string' ? e.lib : null, label: String(e.label || e.repo).slice(0, 80), files: [], licenceSource: { repo: e.repo, revision: e.revision, url: null },
      note: 'Added by the operator, who states this licence.', verifiedOn: null, verifiedBy: 'the operator', enabled: e.enabled !== false,
    });
  }
  return { entries, problems };
}

/** What the page may offer: usable models, and every model that is not usable with the reason. Pure; reads the two settings as plain strings. */
export function resolveModels({ hostValue = '', modelsJson = '' } = {}) {
  const { hosts, base, problems: hp } = parseHosts(hostValue);
  const { entries, problems: mp } = parseOperatorModels(modelsJson);
  const byId = new Map(BUILT_IN.map((b) => [b.id, { ...b, enabled: true }]));
  for (const e of entries) {
    if (byId.has(e.id) && BUILT_IN.some((b) => b.id === e.id)) { const cur = byId.get(e.id); byId.set(e.id, { ...cur, ...(e.lib !== undefined ? { lib: e.lib } : {}), enabled: e.enabled }); } else byId.set(e.id, e);
  }
  const usable = []; const refused = [];
  for (const m of byId.values()) {
    const why = !m.enabled ? 'turned off by the operator'
      : !PERMISSIVE.includes(m.licence) ? `its licence (${m.licence}) is not on the allowed list`
      : !base ? 'the operator has not named a host to load models from (BROWSER_AI_MODEL_HOST)'
      : m.engine === 'webllm' && !m.lib ? 'text generation needs the model library address from the operator (BROWSER_AI_MODELS)'
      : m.engine === 'webllm' && !hostAllowed(hosts, m.lib) ? 'the model library address is not on a host the operator allowed'
      : null;
    if (why) refused.push({ id: m.id, label: m.label, why }); else usable.push(m);
  }
  const pub = (m) => ({ id: m.id, task: m.task, engine: m.engine, repo: m.repo, revision: m.revision, dtype: m.dtype || null, licence: m.licence, downloadMB: m.downloadMB, label: m.label, lib: m.lib || null,
    licenceSource: m.licenceSource, note: m.note, verifiedOn: m.verifiedOn, verifiedBy: m.verifiedBy });
  return { hosts, base, models: usable.map(pub), refused, problems: [...hp, ...mp], catalogue: [...byId.values()].map(pub) };
}
