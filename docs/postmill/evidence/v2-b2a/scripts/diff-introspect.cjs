// usage: node diff-introspect.cjs <a.json> <b.json> [out.json]. Deep-compares two introspection dumps; prints a path-level diff summary.
const fs = require('fs'); const [a, b, out] = process.argv.slice(2);
const A = JSON.parse(fs.readFileSync(a, 'utf8')), B = JSON.parse(fs.readFileSync(b, 'utf8'));
const diffs = []; const walk = (x, y, p) => {
  if (JSON.stringify(x) === JSON.stringify(y)) return;
  if (x && y && typeof x === 'object' && typeof y === 'object' && !Array.isArray(x) && !Array.isArray(y)) {
    for (const k of new Set([...Object.keys(x), ...Object.keys(y)])) walk(x[k], y[k], `${p}.${k}`); return;
  }
  if (Array.isArray(x) && Array.isArray(y)) { const sx = new Set(x.map((v) => JSON.stringify(v))), sy = new Set(y.map((v) => JSON.stringify(v)));
    diffs.push({ path: p, onlyInA: x.filter((v) => !sy.has(JSON.stringify(v))).map((v) => (typeof v === 'object' ? (v.key ?? v.id ?? '<obj>') : v)), onlyInB: y.filter((v) => !sx.has(JSON.stringify(v))).map((v) => (typeof v === 'object' ? (v.key ?? v.id ?? '<obj>') : v)) }); return; }
  diffs.push({ path: p, a: typeof x === 'string' ? x.slice(0, 80) : x, b: typeof y === 'string' ? y.slice(0, 80) : y });
};
walk(A, B, ''); const res = { a, b, identical: diffs.length === 0, diffs };
if (out) fs.writeFileSync(out, JSON.stringify(res, null, 1)); console.log(JSON.stringify(res, null, 1).slice(0, 3500));
