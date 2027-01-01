# Postmill upstream snapshot

- Source: https://github.com/postmill-ai/postmill-app
- Commit: `28dbf3bccfe7448d74ab8904d038b664fdd67379` (tag `v2.0.0`, 2026-12-20). Previous pin: `21505377e1fdb4560b26856d86c9ab19465953c4` (v1.6.0).
- Contents: every file tracked at that commit **except `.github/`** (this project deploys and checks with Netlify only; upstream's GitHub workflows are not carried over), plus two SmartVideo-added entries: this note and `.gitattributes` (`* -text`, so git never rewrites line endings). 6,390 upstream files, copied byte for byte (`git archive v2.0.0`; proven with `diff -rq` against the export: only `.github`, `.gitattributes` and this file differ).
- License: AGPL-3.0 (`LICENSE` in this folder). License basis for SmartVideo's use: see `docs/integrations/POSTMILL_REQUIREMENT_INVENTORY.md`.
- **Never edit files in this folder.** SmartVideo behaviour lives in `services/postmill/patches/*.patch` (applied to a COPY by `services/postmill/apply-patches.sh`) and in adapters outside it (`src/features/postmill/**`, or `src/postmill/**` in OpenHiggsBolt). To update, re-copy from a new upstream commit and change the SHA above and in the inventory.
- This folder is excluded from lint, tests, type-checking and bundling of the host app. It is a source reference and the input for module-by-module ports, not part of the host build.
