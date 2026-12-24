#!/usr/bin/env node
// Generates native-social-providers.json (the provider ids the code table enables) for preflight.mjs, which cannot import TypeScript.
//   node gen-native-providers.mjs          write the file
//   node gen-native-providers.mjs --check  exit 1 when the file is stale (the deploy test runs this)
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const here = dirname(fileURLToPath(import.meta.url))
const table = await import('../muapi/src/providerClassification.ts')
const out = JSON.stringify({ source: 'services/postmill/muapi/src/providerClassification.ts', enabled: [...table.enabledNativeProviderIds()] }, null, 2) + '\n'
const file = join(here, 'native-social-providers.json')
if (process.argv.includes('--check')) {
  let current = ''
  try { current = readFileSync(file, 'utf8') } catch { /* missing */ }
  if (current !== out) { console.error('native-social-providers.json is stale: run node services/postmill/deploy/gen-native-providers.mjs'); process.exit(1) }
} else {
  writeFileSync(file, out)
}
