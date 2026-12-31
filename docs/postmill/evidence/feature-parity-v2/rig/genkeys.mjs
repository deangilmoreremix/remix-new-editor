import { generateKeyPairSync, randomBytes } from 'node:crypto'
import fs from 'node:fs'
const k = () => { const { publicKey, privateKey } = generateKeyPairSync('ed25519'); return { pub: publicKey.export({ type: 'spki', format: 'pem' }), priv: privateKey.export({ type: 'pkcs8', format: 'pem' }) } }
const run = process.argv[2]
fs.writeFileSync(`${run}/hostkeys.json`, JSON.stringify({ smartvid: k(), go: k(), evil: k() }))
fs.writeFileSync(`${run}/secrets.json`, JSON.stringify({ jwt: randomBytes(32).toString('hex'), sso: randomBytes(32).toString('hex'), cid: 'postmill-' + randomBytes(6).toString('hex'), csec: randomBytes(24).toString('hex') }))
