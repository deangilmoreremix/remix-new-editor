// Pure helper for scripts/resolve-generated-conflicts.mjs (kept separate so it can be unit-tested without touching git).
export const START = '<!-- STUDIO-CATALOG:START -->';
export const END = '<!-- STUDIO-CATALOG:END -->';

/** Resolves the conflict hunks that sit inside the catalog block (taking "ours": the generator rewrites it). Returns null when a hunk lies outside it. */
export function resolveBlockConflicts(text) {
  const lines = text.split('\n'); const out = []; let inBlock = false;
  for (let i = 0; i < lines.length; i += 1) {
    const l = lines[i];
    if (l.startsWith('<<<<<<< ')) {
      if (!inBlock) return null;
      let j = i + 1; const ours = [];
      while (j < lines.length && !lines[j].startsWith('=======')) { ours.push(lines[j]); j += 1; }
      while (j < lines.length && !lines[j].startsWith('>>>>>>> ')) j += 1;
      if (j >= lines.length) return null;
      if (ours.some((x) => x.includes(END)) || lines.slice(i, j).some((x) => x.includes(START) || x.includes(END))) return null;
      out.push(...ours); i = j; continue;
    }
    if (l.includes(START)) inBlock = true;
    if (l.includes(END)) inBlock = false;
    out.push(l);
  }
  return out.join('\n');
}
