// RIG ONLY (SIMULATED host app): serves a page that mounts the real host component bundle, plus /approvals backed by the REAL host-core approval
// service and signer. The only simulated part is authentication: the bearer token IS the signed-in person's id (instead of a Clerk JWT).
import http from 'node:http'
import fs from 'node:fs'
import { createApprovalServiceFromEnv, createInMemoryApprovalRows } from '/home/user/remix-new-editor/services/postmill/host-core/src/server.ts'
const [, , appId, port, clerkId] = process.argv
const keys = JSON.parse(fs.readFileSync('/tmp/claude-0/s/590833020237/scratchpad/t2/rig/keys.json', 'utf8'))[appId]
const env = { POSTMILL_APPROVAL_SIGNING_KEY: keys.approvalPriv.replace(/\n/g, '\\n'), POSTMILL_APPROVAL_PUBLIC_KEY: keys.approvalPub }
const rows = createInMemoryApprovalRows()
const host = createApprovalServiceFromEnv(env, { rows })
const LOG = `/tmp/claude-0/s/590833020237/scratchpad/t2/rig/host-${appId}.log.jsonl`
const log = (o) => fs.appendFileSync(LOG, JSON.stringify({ at: new Date().toISOString(), ...o }) + '\n')
const PM = 'http://localhost:4400'
const page = () => `<!doctype html><meta charset=utf-8><title>SIMULATED host ${appId}</title><body style="font:14px sans-serif;background:#111;color:#eee"><h3>SIMULATED SmartVideo host page (${appId}), signed in as ${clerkId}</h3>
<button id=o onclick="window.__open('/launches')">open Postmill</button><div id=root></div>
<script>window.__RIG__=${JSON.stringify({ appId, bridgePublicKey: keys.bridgePub, postmillOrigin: PM, clerkId })};
window.__open=(p)=>{window.__popup=window.open('${PM}'+p)}</script><script src="/host.js"></script>`
http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x')
  if (u.pathname === '/host.js') { res.setHeader('content-type', 'text/javascript'); return res.end(fs.readFileSync('/tmp/claude-0/s/590833020237/scratchpad/t2/rig/host.js')) }
  if (u.pathname === '/approvals' && req.method === 'POST') {
    let body = ''; for await (const c of req) body += c
    const user = (req.headers.authorization || '').replace(/^Bearer /, '')
    if (!user) { res.writeHead(401, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ ok: false, error: { code: 'not_signed_in', message: 'Sign in first.' } })) }
    const parsed = JSON.parse(body)
    const r = await host.service.handle(user, parsed)
    log({ action: parsed.action, user, status: r.status, ok: r.body.ok === true, code: r.body.error?.code })
    res.writeHead(r.status, { 'content-type': 'application/json' }); return res.end(JSON.stringify(r.body))
  }
  res.setHeader('content-type', 'text/html'); res.end(page())
}).listen(Number(port), () => console.log(`SIMULATED host ${appId} on ${port}`))
