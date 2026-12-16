/** Turns raw worker/ONNX Runtime/network failures into a sentence a customer can act on. The raw text is kept (shortened) for support. */
const detail = (raw: string) => raw.replace(/\s+/g, ' ').trim().slice(0, 160);

export function describeModelError(e: unknown): string {
  const raw = e instanceof Error ? e.message : typeof e === 'number' ? `Runtime error code ${e}` : String(e);
  if (/^Runtime error code \d+$/.test(raw)) return raw;
  // the .mjs/.wasm runtime files this site serves (same origin) did not load: deleted, blocked or offline deploy
  if (/dynamically imported module|no available backend|ort-wasm|wasm streaming compile|failed to (?:load|fetch|compile|instantiate).*wasm|WebAssembly\.(?:instantiate|compile)/i.test(raw)) {
    return `The on-device AI engine files could not be loaded (${detail(raw)}). Reload the page and try again.`;
  }
  if (/out of memory|bad_alloc|memory access out of bounds|allocation failed|Array buffer allocation/i.test(raw)) {
    return `This device ran out of memory loading the model (${detail(raw)}). Close other tabs or pick the smallest model.`;
  }
  if (/failed to fetch|networkerror|load failed|network error|ERR_INTERNET_DISCONNECTED|ERR_NAME_NOT_RESOLVED|ERR_CONNECTION/i.test(raw)) {
    return `The model could not be downloaded. Check your internet connection and try again (${detail(raw)}).`;
  }
  if (/could not locate file|unauthorized|\b40[134]\b/i.test(raw)) {
    return `The model files could not be found on Hugging Face (${detail(raw)}).`;
  }
  if (/quota/i.test(raw) || (e as { name?: string } | null)?.name === 'QuotaExceededError') return `Your browser has no room left to store the model (${detail(raw)}). Free some storage and try again.`;
  return raw;
}
