// SIMULATED Clerk: a JWKS endpoint plus a token minter. No real Clerk is contacted.
import https from 'node:https'
import fs from 'node:fs'
import { createRequire } from 'node:module'
const require = createRequire('/home/user/remix-new-editor/package.json')
const { SignJWT, exportJWK, generateKeyPair } = require('jose')
const ISS = 'https://clerk.smartvid.test:5620'
const good = await generateKeyPair('RS256'); const bad = await generateKeyPair('RS256')
const jwk = { ...(await exportJWK(good.publicKey)), kid: 'sim1', alg: 'RS256', use: 'sig' }
https.createServer({ key: fs.readFileSync('/tmp/pm-e2e/run/clerk-key.pem'), cert: fs.readFileSync('/tmp/pm-e2e/run/clerk-cert.pem') }, async (req, res) => {
  const u = new URL(req.url, ISS)
  if (u.pathname === '/jwks.json') { res.setHeader('content-type', 'application/json'); return res.end(JSON.stringify({ keys: [jwk] })) }
  if (u.pathname === '/mint') {
    const q = u.searchParams
    const now = Math.floor(Date.now() / 1000)
    const b = new SignJWT({ fea: q.get('fea') ?? 'u:smartvideo_full_access', org_id: q.get('org') || undefined })
      .setProtectedHeader({ alg: 'RS256', kid: 'sim1' }).setSubject(q.get('sub')).setIssuer(q.get('iss') || ISS)
      .setIssuedAt(now - 5).setExpirationTime(now + Number(q.get('ttl') || 300))
    const tok = await b.sign(q.get('badkey') ? bad.privateKey : good.privateKey)
    res.setHeader('content-type', 'text/plain'); return res.end(tok)
  }
  res.statusCode = 404; res.end()
}).listen(5620, '127.0.0.1', () => console.log('clerk simulator on 5620'))
