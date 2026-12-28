// Splits long text into Ask index chunks of at most `max` characters.
// Breaks only on line boundaries, then on whitespace; a hard cut happens only inside a single token longer than `max`.
// No text is dropped: every non-whitespace character of the input ends up in exactly one piece.

/** Split one over-long line at whitespace into pieces of at most `max` characters. */
function splitLine(line, max) {
  const out = [];
  let rest = line;
  while (rest.length > max) {
    const head = rest.slice(0, max + 1); // a break right after max chars still leaves a piece of exactly max chars
    let cut = head.length - 1;
    while (cut > 0 && !/\s/.test(head[cut])) cut--;
    if (cut <= 0) cut = max; // a single token longer than max: hard cut
    out.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) out.push(rest);
  return out.filter(Boolean);
}

/** Split on paragraph/line boundaries into pieces of at most `max` characters. */
export function splitText(text, max) {
  const out = [];
  let cur = '';
  const push = () => { if (cur.trim()) out.push(cur.trim()); cur = ''; };
  for (const line of String(text).split('\n')) {
    if (line.length > max) {
      push();
      out.push(...splitLine(line, max));
      continue;
    }
    if ((cur + '\n' + line).length > max) push();
    cur += (cur ? '\n' : '') + line;
  }
  push();
  return out;
}
