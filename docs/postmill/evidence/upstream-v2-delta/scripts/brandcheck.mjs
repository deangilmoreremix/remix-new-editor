import * as B from '/home/user/remix-new-editor/services/postmill/brand/apply-brand.mjs'
import { readFileSync, readdirSync, existsSync } from 'node:fs'
import { join } from 'node:path'
const target = process.argv[2]; const res = {}
const root = join(target, 'libraries/react-shared-libraries/src/translation/locales')
const en = readFileSync(join(root, 'en/translation.json'), 'utf8')
res.missingRenamedKeys = B.RENAMED_KEYS.filter((k) => !en.includes(`"${k}":`))
res.renamedKeysTotal = B.RENAMED_KEYS.length
const steps = { copyAssets: () => B.copyAssets(target), renameTitles: () => B.renameTitles(target), renameStringsPartial: () => 'skipped (stops at first missing key)', renameDefaults: () => B.renameDefaults(target), renameDataDeletionPage: () => B.renameDataDeletionPage(target), overrideTexts: () => B.overrideTexts(target) }
for (const [n, f] of Object.entries(steps)) { try { res[n] = { ok: true, value: f() } } catch (e) { res[n] = { ok: false, error: e.message } } }
console.log(JSON.stringify(res, null, 1))
