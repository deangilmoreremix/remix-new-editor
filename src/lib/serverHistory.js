// Server-side MuAPI history (GET /history) folded into the Library. The
// response shape isn't documented, so this reads the common field names and
// ignores anything it can't make sense of; callers treat failure as "no extras".

const VIDEO_RE = /\.(mp4|webm|mov|m4v)(\?|$)/i;
const AUDIO_RE = /\.(mp3|wav|m4a|aac|ogg|flac)(\?|$)/i;

const DONE_STATUSES = new Set(['completed', 'complete', 'succeeded', 'success', 'done', 'finished']);

/** First https/http link in a MuAPI history row. The real row keeps links in output.outputs; older guesses stay as fallbacks. */
function urlOfRow(row) {
  const outs = row?.output?.outputs;
  const fromOutputs = Array.isArray(outs) ? outs.find((u) => typeof u === 'string' && /^https?:\/\//.test(u)) : undefined;
  return fromOutputs
    || row?.url
    || (Array.isArray(row?.outputs) ? row.outputs[0] : undefined)
    || (typeof row?.output === 'string' ? row.output : undefined)
    || row?.result?.url
    || row?.result?.outputs?.[0];
}

export function normalizeServerHistory(payload) {
  const rows = Array.isArray(payload)
    ? payload
    : payload?.items || payload?.data || payload?.history || payload?.results || [];
  if (!Array.isArray(rows)) return [];
  const out = [];
  for (const row of rows) {
    // Failed or still-running jobs have nothing to show; a row with no status field is trusted.
    if (row?.status && !DONE_STATUSES.has(String(row.status).toLowerCase())) continue;
    const url = urlOfRow(row);
    if (typeof url !== 'string' || !/^https?:\/\//.test(url)) continue;
    const path = url.split('?')[0];
    out.push({
      id: row.request_id || row.id || url,
      requestId: row.request_id || row.id,
      url,
      type: VIDEO_RE.test(path) ? 'video' : AUDIO_RE.test(path) ? 'audio' : 'image',
      prompt: row.output?.inputs?.prompt || row.prompt || row.input?.prompt || row.payload?.prompt || '',
      model: row.model || row.endpoint || row.task_name || '',
      timestamp: row.created_at || row.createdAt || row.timestamp || null,
      source: 'server',
    });
  }
  return out;
}

/** Cursor for the next page of a history response, or null at the end. */
export function nextHistoryCursor(payload) {
  const c = payload?.next_cursor ?? payload?.nextCursor ?? payload?.cursor ?? null;
  return typeof c === 'string' && c ? c : null;
}

const DELETED_KEY = 'library_deleted_urls';
const DELETED_MAX = 500;

/** URLs the user deleted from the Library, so MuAPI history doesn't bring them back. */
export function loadDeletedUrls() {
  try {
    const list = JSON.parse(localStorage.getItem(DELETED_KEY) || '[]');
    return new Set(Array.isArray(list) ? list : []);
  } catch {
    return new Set();
  }
}

export function rememberDeletedUrl(url) {
  if (!url) return;
  try {
    const list = [...loadDeletedUrls().add(url)];
    localStorage.setItem(DELETED_KEY, JSON.stringify(list.slice(-DELETED_MAX)));
  } catch { /* storage unavailable: the item may reappear, nothing else breaks */ }
}

/**
 * Local items first; server items are added only when their URL isn't already
 * present and the user hasn't deleted it.
 */
export function mergeServerHistory(localItems, serverItems, deleted = loadDeletedUrls()) {
  const seen = new Set(localItems.map((i) => i.url).filter(Boolean));
  const extras = serverItems.filter((i) => !seen.has(i.url) && !deleted.has(i.url));
  return [...localItems, ...extras].sort((a, b) => new Date(b.timestamp || 0) - new Date(a.timestamp || 0));
}

/** One page: { items, next }. Failure is reported as an empty page so callers keep what they already have. */
export async function fetchServerHistoryPage(client, cursor, { limit = 50, timeoutMs = 8000 } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const payload = await client.getHistory({ cursor, limit }, controller.signal);
    return { items: normalizeServerHistory(payload), next: nextHistoryCursor(payload) };
  } catch {
    return { items: [], next: null, failed: true };
  } finally {
    clearTimeout(timer);
  }
}

/** First page only (kept for existing callers). */
export async function fetchServerHistory(client, { limit = 50, timeoutMs = 8000 } = {}) {
  return (await fetchServerHistoryPage(client, undefined, { limit, timeoutMs })).items;
}

/** Every page up to maxItems (a very large account must not freeze the page). Stops on the first failed page. */
export async function fetchAllServerHistory(client, { pageSize = 50, maxItems = 500, maxPages = 20 } = {}) {
  const all = [];
  let cursor;
  for (let page = 0; page < maxPages && all.length < maxItems; page++) {
    const { items, next } = await fetchServerHistoryPage(client, cursor, { limit: pageSize });
    all.push(...items);
    if (!next || next === cursor) break;
    cursor = next;
  }
  const seen = new Set();
  return all.filter((i) => (seen.has(i.url) ? false : (seen.add(i.url), true))).slice(0, maxItems);
}
