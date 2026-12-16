# Upstream app (vendored)

This directory is https://github.com/calesthio/PhantomReach ("Phantom Reach", local business audits), vendored **unmodified**.
Licence: GNU AGPL-3.0 (`LICENSE`). Source commit: `e3e1c62e335e8676b3d0a6149fe7f4c4b3cfe725`.

Because the licence is AGPL-3.0, anyone who uses the running service over a network must be able to get its source. The source is this
public repository (`apps/phantomreach`, with the unchanged upstream `LICENSE`), and the studio links to it. Do not move this app into a
private repository or change it without publishing the change.

## Local changes (the only differences from upstream)

None. Nothing under this directory is edited. These upstream paths are **left out** on purpose:

| Path | Why it is not vendored |
|---|---|
| `.git/` | History stays upstream. |
| `.github/` | This project uses Netlify for checks and deploys, never GitHub Actions. |
| `AGENTS.md`, `CLAUDE.md`, `GEMINI.md`, `CONVENTIONS.md`, `.cursor/`, `.continue/`, `.aider.conf.yml` | Upstream's coding-assistant rules would conflict with this repository's `AGENT_GUIDE.md` and `CLAUDE.md`. |

Branding, the access gate and the container image live next to it in `../phantomreach-brand/`, so these sources stay exactly as
upstream wrote them and future syncs stay simple.

## Checking it is still upstream's code

```bash
git clone https://github.com/calesthio/PhantomReach /tmp/phantomreach-upstream
git -C /tmp/phantomreach-upstream checkout e3e1c62e335e8676b3d0a6149fe7f4c4b3cfe725
npm run verify:phantomreach -- /tmp/phantomreach-upstream
```

## Running it

It is a Node 20+ server (Next.js 15 + SQLite through `better-sqlite3`), so it cannot be part of the static site build or run in a
Netlify function. See `../phantomreach-brand/README.md` for how it is built into a container, protected and embedded.
