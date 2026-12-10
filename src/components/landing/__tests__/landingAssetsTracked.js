// Files under public/ that git ignores pass fs.existsSync on a developer's machine but never reach the deploy
// (.gitignore ignores *.jpg, which once dropped every poster). Returns the given public URLs git does not track,
// or null when git is not available (so the check is skipped, not failed).
import { execFileSync } from 'node:child_process';

export function untrackedPublicFiles(urls) {
  let tracked;
  try {
    tracked = new Set(
      execFileSync('git', ['ls-files', 'public/landing'], { cwd: process.cwd(), encoding: 'utf8', maxBuffer: 1 << 26 })
        .split('\n')
        .filter(Boolean),
    );
  } catch {
    return null;
  }
  if (tracked.size === 0) return null;
  return urls.filter((u) => !tracked.has(`public${u}`));
}
