// SmartWarmupAI is a hosted service, so the upstream text about running the software yourself is left out. This works on
// the markdown source before it is rendered: a paragraph, list item, table row, code block or whole section that talks about
// self-hosting is dropped, and a heading left with nothing under it goes with it. Pages that are only about self-hosting are
// not published at all (see OMITTED in build.mjs).
export const HOSTING = /self[- ]?host|\bwarmblyctl\b|\bwarmbly-ops\b|bare[- ]metal|\bcoolify\b|\bfargate\b|\bdocker[- ]compose\b|\bhelm chart\b|\bthat instance\b|\b(your|own) own instance\b|\bown instance\b|runs your instance|pool[-_]link|cloud[-_]link|linked[- ]instance|\b(the|an?|your|instance|installation) operators?\b|\boperator (panel|notifications?|console|keys?|email|alerts?)\b|CREDENTIALS_ENCRYPTION_KEY|instance panel|your own (server|infrastructure|hardware)\b|on your (own )?(server|machine|hardware)\b|billing|\ballowance\b|\bsubscriptions?\b|invoice|\bstripe\b|\btop[- ]?ups?\b|\b(ai|workspace|usage|shared) balance\b|\bspend(ing)? (cap|limit)s?\b|\bpaid plans?\b|\bfree trial\b|\bpartnership\b|\bpricing\b|\bprice list\b|\bmetered\b|\bai credits?\b|\b(plan|payment|insufficient|balance|billing|quota)_[a-z_]+|_allowance|allowance_/i;

/** The agent skills drive the API with the warmblyctl binary, so for them that name is a real command, not self-hosting. */
export const HOSTING_SKILL = /self[- ]?host|\bwarmbly-ops\b|bare[- ]metal|\bcoolify\b|\bfargate\b|\bdocker[- ]compose\b|\bhelm chart\b|\bthat instance\b|\b(your|own) own instance\b|\bown instance\b|runs your instance|pool[-_]link|cloud[-_]link|linked[- ]instance|\b(the|an?|your|instance|installation) operators?\b|\boperator (panel|notifications?|console|keys?|email|alerts?)\b|CREDENTIALS_ENCRYPTION_KEY|instance panel|your own (server|infrastructure|hardware)\b|on your (own )?(server|machine|hardware)\b|billing|\ballowance\b|\bsubscriptions?\b|invoice|\bstripe\b|\btop[- ]?ups?\b|\b(ai|workspace|usage|shared) balance\b|\bspend(ing)? (cap|limit)s?\b|\bpaid plans?\b|\bfree trial\b|\bpartnership\b|\bpricing\b|\bprice list\b|\bmetered\b|\bai credits?\b|\b(plan|payment|insufficient|balance|billing|quota)_[a-z_]+|_allowance|allowance_|restore an instance|\bplatform admin/i;
let active = HOSTING;
const isFence = (l) => /^\s*(```|~~~)/.test(l);
const isTag = (l) => /^\s*<\/?[A-Za-z][^>]*>\s*$/.test(l) || /^\s*<[A-Za-z][^>]*>\s*$/.test(l);
// Drops the sentences of one line that talk about self-hosting and keeps the rest; null when nothing is left.
export function stripSentences(line) {
  const m = /^(\s*(?:[-*+]|\d+[.)])\s+)?([\s\S]*)$/.exec(line); const lead = m[1] ?? "", text = m[2];
  const parts = text.split(/(?<=[.!?])\s+(?=[A-Z`*\[(])/); const kept = parts.filter((x) => !active.test(x));
  if (kept.length === parts.length) return line;
  return kept.length ? lead + kept.join(" ") : null;
}
const headingLevel = (l) => { const m = /^(#{1,6})\s+\S/.exec(l); return m ? m[1].length : 0; };

// Removes a whole JSX element (Fold, Callout, ...) whose opening tag names self-hosting, e.g. title="Self-hosted instances need ...".
function dropElements(lines) {
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    const m = /^\s*<([A-Z][A-Za-z]*)\b[^>]*>\s*$/.exec(lines[i]);
    if (m && active.test(lines[i]) && !/\/>\s*$/.test(lines[i])) {
      let depth = 1, j = i + 1;
      for (; j < lines.length && depth > 0; j++) {
        if (new RegExp(`^\\s*<${m[1]}\\b[^>]*>\\s*$`).test(lines[j]) && !/\/>\s*$/.test(lines[j])) depth++;
        else if (new RegExp(`^\\s*</${m[1]}>\\s*$`).test(lines[j])) depth--;
      }
      i = j - 1; continue;
    }
    out.push(lines[i]);
  }
  return out;
}

export function dropSelfHosting(md, { skill = false } = {}) {
  active = skill ? HOSTING_SKILL : HOSTING;
  try { return filterMarkdown(md); } finally { active = HOSTING; }
}
function filterMarkdown(md) {
  const fm = /^---\n[\s\S]*?\n---\n/.exec(md);
  const head = fm ? fm[0] : "";
  const lines = dropElements((fm ? md.slice(head.length) : md).split("\n"));

  // 1. Split into units: fenced code blocks, and runs of non-blank lines.
  const units = [];
  for (let i = 0; i < lines.length;) {
    if (isFence(lines[i])) { let j = i + 1; while (j < lines.length && !isFence(lines[j])) j++; units.push({ kind: "fence", lines: lines.slice(i, j + 1) }); i = j + 1; continue; }
    if (lines[i].trim() === "") { units.push({ kind: "blank", lines: [lines[i]] }); i++; continue; }
    let j = i; while (j < lines.length && lines[j].trim() !== "" && !isFence(lines[j])) j++;
    units.push({ kind: "text", lines: lines.slice(i, j) }); i = j;
  }

  // 2. Filter each unit.
  const keep = [];
  for (const u of units) {
    if (u.kind === "blank") { keep.push(u); continue; }
    if (u.kind === "fence") { if (!u.lines.some((l) => active.test(l))) keep.push(u); continue; }
    const ls = u.lines;
    if (!ls.some((l) => active.test(l))) { keep.push(u); continue; }
    if (ls.every((l) => /^\s*\|/.test(l))) { // table: drop matching rows, or the whole table when its header matches
      if (active.test(ls[0])) { const t = ls.filter(isTag); if (t.length) keep.push({ kind: "text", lines: t }); continue; }
      const rest = ls.filter((l, i) => i < 2 || !active.test(l)); keep.push({ kind: "text", lines: rest }); continue;
    }
    if (ls.some((l) => /^(\s*[-*+]|\s*\d+[.)])\s/.test(l)) && /^(\s*[-*+]|\s*\d+[.)])\s/.test(ls[0])) { // list: drop matching items with their continuation lines
      const items = []; for (const l of ls) { if (/^([-*+]|\d+[.)])\s/.test(l) || !items.length) items.push([l]); else items[items.length - 1].push(l); }
      const rest = items.flatMap((it) => {
        if (!it.some((l) => active.test(l))) return it;
        const tags = it.filter(isTag); const body = it.filter((l) => !isTag(l));
        // A sentence can wrap over several source lines: filter the item's wrapped text as one, then the lines after it
        // (nested lists, code) on their own.
        let k = 1; while (k < body.length && !/^\s*([-*+]|\d+[.)])\s/.test(body[k]) && !isFence(body[k]) && body[k].trim()) k++;
        const text = body.slice(0, k).map((l, n) => (n ? l.trim() : l.trimEnd())).join(" ");
        const first = stripSentences(text); if (first === null) return tags; // the item itself is about self-hosting
        const more = body.slice(k).flatMap((l) => { if (!active.test(l)) return [l]; const r = stripSentences(l); return r === null ? [] : [r]; });
        return [first, ...more, ...tags];
      });
      if (rest.length) keep.push({ kind: "text", lines: rest }); continue;
    }
    if (ls.some((l) => /^\s*<\/?[A-Za-z]/.test(l))) { // JSX: keep the tags, drop the matching text lines
      const rest = ls.filter((l) => isTag(l) || !active.test(l)); keep.push({ kind: "text", lines: rest }); continue;
    }
    if (headingLevel(ls[0]) && active.test(ls[0])) { keep.push({ kind: "dropsection", level: headingLevel(ls[0]), lines: [] }); const t = ls.filter(isTag); if (t.length) keep.push({ kind: "text", lines: t }); continue; }
    // a paragraph: drop it (a heading line stuck to it stays)
    if (!headingLevel(ls[0])) { const joined = ls.filter((l) => !isTag(l)); const r = stripSentences(joined.join(" ")); if (r !== null && r.trim()) { keep.push({ kind: "text", lines: [...ls.filter((l) => /^\s*<[A-Za-z]/.test(l) && isTag(l)), r, ...ls.filter((l) => /^\s*<\//.test(l) && isTag(l))] }); continue; } }
    const h = ls.filter((l, i) => isTag(l) || (i === 0 && headingLevel(l) && !active.test(l)));
    if (h.length) keep.push({ kind: "text", lines: h });
  }

  // 3. Whole sections under a heading about self-hosting.
  const out = []; let skipLevel = 0;
  for (const u of keep) {
    if (u.kind === "dropsection") { skipLevel = u.level; continue; }
    const lvl = u.kind === "text" ? headingLevel(u.lines[0]) : 0;
    if (skipLevel) { if (lvl && lvl <= skipLevel) skipLevel = 0; else { if (u.kind === "text" && u.lines.some(isTag)) out.push({ kind: "text", lines: u.lines.filter(isTag) }); continue; } }
    out.push(u);
  }

  // 4. A heading with nothing under it (next non-blank unit is a heading of the same or higher level, or the end).
  const res = [];
  for (let i = 0; i < out.length; i++) {
    const u = out[i]; const lvl = u.kind === "text" ? headingLevel(u.lines[0]) : 0;
    if (lvl && u.lines.length === 1) {
      let k = i + 1; while (k < out.length && out[k].kind === "blank") k++;
      const next = out[k]; const nl = next && next.kind === "text" ? headingLevel(next.lines[0]) : 0;
      if (!next || (nl && nl <= lvl)) continue;
    }
    res.push(u);
  }
  const head2 = head.replace(/^(description:\s*)(["']?)(.*?)\2\s*$/m, (all, k, q, text) => { const r = stripSentences(text); return r === null ? `${k}""` : r === text ? all : `${k}${q}${r}${q}`; });
  return head2 + res.map((u) => u.lines.join("\n")).join("\n").replace(/\n{3,}/g, "\n\n");
}
