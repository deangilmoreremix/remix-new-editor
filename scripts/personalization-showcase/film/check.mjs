import fs from 'fs'; const s = fs.readFileSync('src/films.ts', 'utf8'); const lib = JSON.parse(fs.readFileSync('registry.json')); const used = [...s.matchAll(/\['([A-Z]\w+)',/g)].map((m) => m[1]); const by = Object.fromEntries(lib.map((r) => [r[0], r]));
const bad = used.filter((u) => !by[u]); const dup = used.filter((u, i) => used.indexOf(u) !== i); const slugs = new Set(used.map((u) => by[u]?.[2])); const all = new Set(lib.map((r) => r[2]));
console.log(used.length, 'shots', slugs.size, 'recipes of', all.size, { bad, dup, missing: [...all].filter((x) => !slugs.has(x)) });
