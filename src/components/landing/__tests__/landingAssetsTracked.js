// Files under public/ that git ignores pass fs.existsSync on a developer's machine but never reach the deploy
// (.gitignore ignores *.jpg, which once dropped every poster). Returns the given public URLs git does not track,
// or null when git is not available (so the check is skipped, not failed).
import { execFileSync } from 'node:child_process';

export function untrackedPublicFiles(urls) {
  let tracked;
  try {
    tracked = new Set(
      // the folders the URLs live in (public/landing for the clips; the Timeline Editor library's own thumbnails elsewhere)
      execFileSync('git', ['ls-files', ...new Set(['public/landing', ...urls.map((u) => `public/${u.split('/')[1]}`)])], { cwd: process.cwd(), encoding: 'utf8', maxBuffer: 1 << 26 })
        .split('\n')
        .filter(Boolean),
    );
  } catch {
    return null;
  }
  if (tracked.size === 0) return null;
  return urls.filter((u) => !tracked.has(`public${u}`));
}
