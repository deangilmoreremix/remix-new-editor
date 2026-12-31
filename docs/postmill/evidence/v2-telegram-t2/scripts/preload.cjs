// LOCAL RIG ONLY (never shipped): points the BUILT provider at the fake Bot API through the 0020/0021 test seam. The seam itself refuses
// when NODE_ENV is "production", so this preload sets NODE_ENV to "test" for the single createSecureTelegramBot call and restores it.
const path = require('path')
const root = process.env.RIG_TREE
const sec = require(path.join(root, 'apps/backend/dist/libraries/providers/telegram/src/v1/security.js'))
const { TelegramProvider } = require(path.join(root, 'apps/backend/dist/libraries/providers/telegram/src/v1/social.adapter.js'))
const base = process.env.RIG_FAKE_BASE
TelegramProvider.prototype.createBot = function (token, options = {}) {
  const prev = process.env.NODE_ENV
  process.env.NODE_ENV = 'test'
  try { return sec.createSecureTelegramBot(token, options, { baseApiUrl: base }) } finally { process.env.NODE_ENV = prev }
}
console.log('[rig] Telegram provider pointed at', base)
