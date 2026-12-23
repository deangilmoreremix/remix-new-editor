import fs from 'node:fs'; import { createPrivateKey, sign, randomBytes } from 'node:crypto'
const keys = JSON.parse(fs.readFileSync(`${process.env.RUN}/hostkeys.json`, 'utf8')); const b = (x) => Buffer.from(x).toString('base64url')
const iat = Math.floor(Date.now() / 1000)
const h = b(JSON.stringify({ alg: 'EdDSA', typ: 'JWT' })), p = b(JSON.stringify({ iss: 'smartvid', aud: 'postmill', sub: 'rd1', ent: ['social'], iat, exp: iat + 60, jti: randomBytes(16).toString('hex') }))
const jwt = `${h}.${p}.${b(sign(null, Buffer.from(`${h}.${p}`), createPrivateKey(keys.smartvid.priv)))}`
const r = await fetch(`http://127.0.0.1:6610/sso/handoff?token=${jwt}`, { redirect: 'manual' })
console.log('handoff while Redis is down:', r.status, (await r.text()).slice(0, 120), 'set-cookie:', !!r.headers.get('set-cookie'))
