/**
 * Token checks for a Smart Speech line against the app's one token registry (components/personalize/tokenSchema.js, passed in as
 * `canonical`: name -> canonical key or null). Pure functions:
 *   - checkTokens: every {{token}} classed as current, an old spelling (it resolves, but is not the canonical name) or unknown;
 *   - migrateLegacyTokens: old spellings and other bracket styles ({first_name}, [First Name], %first_name%, <<first_name>>) rewritten to
 *     the canonical {{firstName}}. Only names the registry knows are touched, so ordinary words in brackets are left alone.
 */

/** @returns {{ items: Array<{ raw: string, name: string, key: string|null, status: 'ok'|'legacy'|'unknown' }>, unknown: string[], legacy: Array<{from:string,to:string}> }} */
export function checkTokens(text, canonical) {
  const items = [];
  for (const m of String(text ?? '').matchAll(/\{\{\s*([^{}]+?)\s*\}\}/g)) {
    const body = m[1].trim();
    const mod = body.match(/^(d|default|up|uppercase)\s+(\S+)/);
    const name = mod ? mod[2] : body.split(/\s+(?=")/)[0].split('|')[0].trim();
    const key = canonical(name);
    items.push({ raw: m[0], name, key, status: !key ? 'unknown' : key === name ? 'ok' : 'legacy' });
  }
  const seen = new Set();
  const legacy = items.filter((i) => i.status === 'legacy' && !seen.has(i.name) && seen.add(i.name)).map((i) => ({ from: i.name, to: i.key }));
  return { items, unknown: [...new Set(items.filter((i) => i.status === 'unknown').map((i) => i.name))], legacy };
}

const OTHER = [/\{([A-Za-z][\w ]{1,40})\}(?!\})/g, /\[([A-Za-z][\w ]{1,40})\]/g, /%([A-Za-z][\w ]{1,40})%/g, /<<\s*([A-Za-z][\w ]{1,40})\s*>>/g];

/** @returns {{ text: string, changes: Array<{from:string,to:string}> }} */
export function migrateLegacyTokens(text, canonical) {
  const changes = [];
  const note = (from, to) => { if (!changes.some((c) => c.from === from)) changes.push({ from, to }); };
  let out = String(text ?? '').replace(/\{\{\s*([^{}]+?)\s*\}\}/g, (m, body) => {
    const mod = body.trim().match(/^(d|default|up|uppercase)\s+(\S+)(.*)$/);
    const name = mod ? mod[2] : body.trim();
    const key = canonical(name);
    if (!key || key === name) return m;
    note(m, `{{${mod ? `${mod[1]} ${key}${mod[3]}` : key}}}`);
    return `{{${mod ? `${mod[1]} ${key}${mod[3]}` : key}}}`;
  });
  for (const re of OTHER) {
    out = out.replace(re, (m, name) => {
      if (m.startsWith('{{') ) return m;
      const key = canonical(name.trim());
      if (!key) return m;
      note(m, `{{${key}}}`);
      return `{{${key}}}`;
    });
  }
  return { text: out, changes };
}
