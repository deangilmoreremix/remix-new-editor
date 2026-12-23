#!/usr/bin/env node
// npm run docs:resolve : finishes the merge conflicts that generated files cause, safely.
//
// Several tracked files are build output (studio catalog, Ask index, guide index). When two branches both
// regenerate them, git reports conflicts that carry no information: the generators rewrite the files anyway.
// Run this in the middle of `git merge origin/develop` (or a rebase) and it:
//   1. fully generated files (STUDIO_FEATURE_CATALOG.md, askIndex.json, askJourneyList.json, studioGuideIndex.json):
//      drops the conflict by taking either side, since the generator rewrites the whole file;
//   2. README.md and docs/STUDIOS_AND_PAGES.md: only conflicts INSIDE the STUDIO-CATALOG block are dropped. Conflicts
//      outside it are hand-written text and stay for you (the script leaves that file alone and says so);
//   3. regenerates everything, then stages only the files it fully resolved.
// It never touches a file that is not in the lists below.
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { resolveBlockConflicts } from './generatedConflicts.mjs';

const WHOLE = ['docs/STUDIO_FEATURE_CATALOG.md', 'src/data/askIndex.json', 'src/data/askJourneyList.json', 'src/data/studioGuideIndex.json'];
const BLOCK = ['README.md', 'docs/STUDIOS_AND_PAGES.md'];
const git = (...a) => execFileSync('git', a, { encoding: 'utf8' }).trim();

const unmerged = new Set(git('diff', '--name-only', '--diff-filter=U').split('\n').filter(Boolean));
// A clean merge can still leave the generated files stale (one branch renames a studio, the other adds a journey for
// it), so regenerate even when git reports no conflict.
if (!unmerged.size) console.log('docs:resolve: no files are in conflict. Regenerating to catch stale generated files.');
// The Ask generator writes both files; stage them together so the commit never carries one without the other.
const ASK_PAIR = ['src/data/askIndex.json', 'src/data/askJourneyList.json'];
const ours = (f) => git('checkout', '--ours', '--', f);
const staged = []; const left = [];

for (const f of WHOLE) if (unmerged.has(f)) { ours(f); staged.push(f); unmerged.delete(f); }
for (const f of BLOCK) {
  if (!unmerged.has(f)) continue;
  const fixed = resolveBlockConflicts(fs.readFileSync(f, 'utf8'));
  if (fixed === null) { left.push(f); } else { fs.writeFileSync(f, fixed); staged.push(f); }
  unmerged.delete(f);
}
// docs:studios rewrites the STUDIO-CATALOG span even when a file still holds conflict markers, which would erase the
// other branch's hand-written text. Keep a copy of every file we refused to resolve and put it back afterwards.
const kept = new Map(left.map((f) => [f, fs.readFileSync(f, 'utf8')]));
const restoreKept = () => { for (const [f, text] of kept) fs.writeFileSync(f, text); };
const run = (cmd, args) => { const r = spawnSync(cmd, args, { stdio: 'inherit' }); if (r.status !== 0) { restoreKept(); console.error(`docs:resolve: "${cmd} ${args.join(' ')}" failed`); process.exit(r.status || 1); } };
run('npm', ['run', 'docs:studios']);
restoreKept();
run('npm', ['run', 'build:ask-index']);
run('npm', ['run', 'build:studio-guides', '--', '--index-only']);
// Stage every regenerated output, including files that merged cleanly but needed a new count, and skip the ones kept for manual resolution.
const toAdd = [...new Set([...staged, ...ASK_PAIR, ...WHOLE, ...BLOCK])].filter((f) => fs.existsSync(f) && !left.includes(f));
if (toAdd.length) git('add', '--', ...toAdd);
console.log(`\ndocs:resolve: resolved and staged ${toAdd.length} generated file(s): ${toAdd.join(', ') || 'none'}`);
if (left.length) console.log(`docs:resolve: NOT touched (conflicts outside the generated block, fix by hand): ${left.join(', ')}`);
if (unmerged.size) console.log(`docs:resolve: other conflicted files are not generated and are yours to resolve: ${[...unmerged].join(', ')}`);
if (left.length || unmerged.size) process.exit(2);
console.log('docs:resolve: now run: npm run lint && git commit --no-edit');
