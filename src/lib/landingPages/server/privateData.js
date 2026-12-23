/**
 * Owner-only page data that may live in `config` (before the landing_pages_private_profile migration) or in the
 * owner-only table `landing_page_private` (after it). Owner reads merge the table back into `config` so callers see one shape.
 * Public reads never use this (publicRow strips the keys). Never throws: a missing table or any lookup error means "nothing stored".
 */
export const PRIVATE_KEYS = ['businessProfile', 'imports'];

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

/** Map of page id -> stored private data object for the owner's pages (empty on any problem). */
export async function readPrivateData(db, userId, pageIds) {
  const out = new Map();
  const ids = [...new Set((pageIds || []).filter((x) => typeof x === 'string'))];
  if (!ids.length) return out;
  try {
    const { data, error } = await db.from('landing_page_private').select('page_id, data').eq('clerk_user_id', userId).in('page_id', ids);
    if (error || !Array.isArray(data)) return out; // table not there yet (before the migration) or not readable
    for (const r of data) if (r && isObj(r.data)) out.set(r.page_id, r.data);
  } catch (e) {
    console.warn('landing_page_private lookup failed', e?.message || e);
  }
  return out;
}

function mergeRow(row, stored) {
  if (!row || !isObj(row.config) || !stored) return row;
  const config = { ...row.config };
  for (const k of PRIVATE_KEYS) if (stored[k] !== undefined && stored[k] !== null && config[k] === undefined) config[k] = stored[k];
  return { ...row, config };
}

/** Owner rows (one or many) with the private keys put back into `config`. Keys already in `config` win (pre-migration rows). */
export async function withPrivateData(db, userId, rows) {
  const list = Array.isArray(rows) ? rows : rows ? [rows] : [];
  if (!list.length) return rows;
  const map = await readPrivateData(db, userId, list.map((r) => r?.id));
  const merged = list.map((r) => mergeRow(r, map.get(r?.id)));
  return Array.isArray(rows) ? merged : merged[0];
}
