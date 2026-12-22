const { generateKeyPairSync } = require('node:crypto'); const fs = require('fs')
const k = generateKeyPairSync('ed25519')
fs.writeFileSync('approval-private.pem', k.privateKey.export({ type: 'pkcs8', format: 'pem' }))
fs.writeFileSync('approval-public-keys.json', JSON.stringify({ smartvid: k.publicKey.export({ type: 'spki', format: 'pem' }) }))
