// STUB Bluesky service (NOT live): a local TLS double for bsky.social / pds.bsky.network / ... on 127.0.0.1:443. It accepts any app password
// and records WHAT it received (method, path, host, whether an Authorization header was present, the post text). It NEVER logs a password.
import https from 'node:https'
import fs from 'node:fs'
const LOG = '/tmp/pub02/rig/bsky-double.log.jsonl'
const rec = (o) => fs.appendFileSync(LOG, JSON.stringify({ at: new Date().toISOString(), ...o }) + '\n')
const DID = 'did:plc:pub02doublexxxxxxxxxxxxx'
let n = 0
https.createServer({ key: fs.readFileSync('/tmp/pub02/rig/bsky-key.pem'), cert: fs.readFileSync('/tmp/pub02/rig/bsky-cert.pem') }, async (req, res) => {
  const chunks = []; for await (const c of req) chunks.push(c)
  const raw = Buffer.concat(chunks)
  const u = new URL(req.url, 'https://x')
  const host = req.headers.host
  const json = (code, body) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)) }
  let body = null
  if ((req.headers['content-type'] || '').includes('json') && raw.length) { try { body = JSON.parse(raw.toString()) } catch { /* ignore */ } }
  const entry = { method: req.method, host, path: u.pathname, hasAuthorization: !!req.headers.authorization, bytes: raw.length }
  if (u.pathname === '/xrpc/com.atproto.server.createSession') {
    entry.note = `login for identifier=${body?.identifier} (password received: ${typeof body?.password === 'string' ? 'yes, length ' + body.password.length : 'no'}, not logged)`
    rec(entry)
    return json(200, { accessJwt: 'DOUBLE-ACCESS-JWT', refreshJwt: 'DOUBLE-REFRESH-JWT', handle: String(body?.identifier || 'double.bsky.social'), did: DID, active: true,
      didDoc: { '@context': ['https://www.w3.org/ns/did/v1'], id: DID, alsoKnownAs: [`at://${body?.identifier}`], service: [{ id: '#atproto_pds', type: 'AtprotoPersonalDataServer', serviceEndpoint: 'https://pds.bsky.network' }] } })
  }
  if (u.pathname.startsWith('/img/avatar/')) { rec({ ...entry, note: 'avatar image' }); res.writeHead(200, { 'content-type': 'image/jpeg' }); return res.end(Buffer.from('/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=', 'base64')) }
  if (u.pathname === '/xrpc/com.atproto.server.getSession') { rec(entry); return json(200, { handle: 'double.bsky.social', did: DID, active: true }) }
  if (u.pathname === '/xrpc/app.bsky.actor.getProfile') { rec(entry); return json(200, { did: DID, handle: 'double.bsky.social', displayName: 'Double Account', avatar: 'https://cdn.bsky.app/img/avatar/double.jpg' }) }
  if (u.pathname === '/xrpc/com.atproto.repo.uploadBlob') { entry.note = `blob ${req.headers['content-type']}`; rec(entry); return json(200, { blob: { $type: 'blob', ref: { $link: 'bafkreigh2akiscaildcqabsyg3dfr6chu3fgpregiymsck7e7aqa4s52zy' }, mimeType: req.headers['content-type'] || 'image/jpeg', size: raw.length } }) }
  if (u.pathname === '/xrpc/com.atproto.repo.createRecord') {
    n += 1
    entry.note = `createRecord collection=${body?.collection} text=${JSON.stringify(body?.record?.text)} images=${body?.record?.embed?.images?.length ?? 0}`
    rec(entry)
    return json(200, { uri: `at://${DID}/app.bsky.feed.post/3pub02double${String(n).padStart(3, '0')}`, cid: 'bafyreibvjvcv745gig4mvqs4hctx4zfkono4rjejm2ta6gtyzkqxfjeily', commit: { cid: 'bafyreibvjvcv745gig4mvqs4hctx4zfkono4rjejm2ta6gtyzkqxfjeily', rev: '3jzfcijpj2z2a' }, validationStatus: 'valid' })
  }
  entry.note = 'unhandled'; rec(entry)
  json(404, { error: 'NotFound', message: 'double: no such method' })
}).listen(443, '127.0.0.1', () => console.log('STUB bluesky double on 127.0.0.1:443'))
