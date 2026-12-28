# Postmill upstream snapshot

- Source: https://github.com/postmill-ai/postmill-app
- Commit: `21505377e1fdb4560b26856d86c9ab19465953c4` (v1.6.0)
- Contents: every file tracked at that commit **except `.github/`** (this project deploys and checks with Netlify only; upstream's GitHub workflows are not carried over). 5,142 files, copied byte for byte (verified file by file).
- License: AGPL-3.0 (`LICENSE` in this folder). License basis for SmartVideo's use: see `docs/integrations/POSTMILL_REQUIREMENT_INVENTORY.md`.
- **Never edit files in this folder.** SmartVideo behaviour goes in adapters outside it (`src/features/postmill/**`, or `src/postmill/**` in OpenHiggsBolt). To update, re-copy from a new upstream commit and change the SHA above and in the inventory.
- This folder is excluded from lint, tests, type-checking and bundling of the host app. It is a source reference and the input for module-by-module ports, not part of the host build.
