// RIG ONLY: throwaway Ed25519 keys (approval signing + bridge verification). Written next to the rig; nothing is committed.
import { generateKeyPairSync } from 'node:crypto'
import fs from 'node:fs'
const out = {}
for (const app of ['smartvid', 'go']) {
  const a = generateKeyPairSync('ed25519'); const b = generateKeyPairSync('ed25519')
  out[app] = { approvalPriv: a.privateKey.export({ type: 'pkcs8', format: 'pem' }), approvalPub: a.publicKey.export({ type: 'spki', format: 'pem' }), bridgePub: b.publicKey.export({ type: 'spki', format: 'pem' }) }
}
fs.writeFileSync('/tmp/claude-0/s/590833020237/scratchpad/t2/rig/keys.json', JSON.stringify(out))
fs.writeFileSync('/tmp/claude-0/s/590833020237/scratchpad/t2/rig/approval-public-keys.json', JSON.stringify({ smartvid: out.smartvid.approvalPub, go: out.go.approvalPub }))
console.log('keys written (public halves only shown):', Object.keys(out))
