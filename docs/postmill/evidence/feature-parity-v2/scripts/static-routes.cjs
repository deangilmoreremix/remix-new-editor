// STATIC route extraction: every @Controller + @Get/@Post/@Put/@Patch/@Delete/@All/@Sse/@Head/@Options method decorator under apps/backend/src
// and libraries/nestjs-libraries/src (TypeScript compiler API, no execution). usage: node static-routes.cjs <treeDir> <out.json>
const fs = require('fs'); const path = require('path'); const { createRequire } = require('module');
const [tree, out] = process.argv.slice(2);
const ts = createRequire(path.join(tree, 'package.json'))('typescript');
const METHODS = { Get: 'GET', Post: 'POST', Put: 'PUT', Patch: 'PATCH', Delete: 'DELETE', All: 'ALL', Head: 'HEAD', Options: 'OPTIONS', Sse: 'GET(sse)' };
const walk = (d, acc = []) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { if (e.name === 'node_modules' || e.name === 'dist') continue; const p = path.join(d, e.name); e.isDirectory() ? walk(p, acc) : /\.ts$/.test(e.name) && !/\.(spec|test|d)\.ts$/.test(e.name) && acc.push(p); } return acc; };
const lit = (n) => { if (!n) return ''; if (ts.isStringLiteralLike(n)) return n.text; if (ts.isArrayLiteralExpression(n)) return n.elements.map(lit).join('|'); return `<expr:${n.getText().slice(0, 40)}>`; };
const rows = [];
for (const root of ['apps/backend/src', 'libraries/nestjs-libraries/src']) for (const f of walk(path.join(tree, root))) {
  const src = fs.readFileSync(f, 'utf8'); if (!/@Controller/.test(src)) continue;
  const sf = ts.createSourceFile(f, src, ts.ScriptTarget.Latest, true);
  const decs = (n) => (ts.canHaveDecorators(n) ? ts.getDecorators(n) || [] : []);
  sf.forEachChild((n) => { if (!ts.isClassDeclaration(n)) return; const cd = decs(n).find((d) => ts.isCallExpression(d.expression) && d.expression.expression.getText() === 'Controller'); if (!cd) return;
    const prefix = lit(cd.expression.arguments[0]); 
    for (const m of n.members) for (const d of decs(m)) { if (!ts.isCallExpression(d.expression)) continue; const nm = d.expression.expression.getText(); if (!METHODS[nm]) continue; rows.push({ file: path.relative(tree, f), cls: n.name?.text, handler: m.name?.getText(), method: METHODS[nm], path: ('/' + [prefix, lit(d.expression.arguments[0])].filter(Boolean).join('/')).replace(/\/+/g, '/') }); } });
}
rows.sort((a, b) => (a.method + a.path).localeCompare(b.method + b.path));
fs.writeFileSync(out, JSON.stringify(rows, null, 1)); console.log(rows.length, 'decorated handlers,', new Set(rows.map((r) => r.file)).size, 'controller files');
