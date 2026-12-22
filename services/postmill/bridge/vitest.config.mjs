// The repo-root vitest configs exclude services/postmill/**, so the bridge carries its own (run from the repo root:
// `npx vitest run --config services/postmill/bridge/vitest.config.mjs`). Pure TypeScript + WebCrypto run in node; the
// dialog test opts into jsdom with a docblock.
import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

const here = fileURLToPath(new URL('.', import.meta.url));
const repo = resolve(here, '..', '..', '..');
const stub = (name) => resolve(here, 'test', 'stubs', name);
export default defineConfig({
  root: here,
  oxc: { jsx: { runtime: 'automatic' } },
  resolve: {
    alias: {
      '@postmill-ai/helpers/utils/custom.fetch': stub('fetch.ts'),
      '@postmill-ai/react/translation/get.transation.service.client': stub('translation.ts'),
      '@postmill-ai/react/translation/i18next': stub('i18next.ts'),
      '@postmill-ai/frontend/components/media-tools/budget-error': resolve(repo, 'vendor/postmill/apps/frontend/src/components/media-tools/budget-error.ts'),
      '@postmill-ai/react/form/button': stub('button.tsx'),
      '@postmill-ai/react/helpers/safe.image': stub('safeImage.tsx'),
      '@postmill-ai/nestjs-libraries/media/designer-doc/bulk-variables': stub('bulkVariables.ts'),
      '@postmill-ai/frontend/components/shared/csv': resolve(repo, 'vendor/postmill/apps/frontend/src/components/shared/csv.ts'),
    },
  },
  test: { environment: 'node', include: ['test/**/*.test.{ts,tsx}'], globals: false, testTimeout: 15000 },
});
