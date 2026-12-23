// LOCAL RIG ONLY: the fake Telegram Bot API of patch 0021 plus a tiny control server (127.0.0.1) so a separate process can read what the
// fake received and push `/connect` updates. Nothing here is Telegram; no token or chat is real.
import http from 'node:http'
import { startFakeTelegram } from '/tmp/claude-0/s/590833020237/scratchpad/t2/work21/libraries/providers/telegram/src/v1/fake-telegram-api.testkit.ts'
const TOKENS = (process.env.FAKE_TOKENS || '').split(',').filter(Boolean)
const fake = await startFakeTelegram({ port: Number(process.env.FAKE_PORT || 8801), tokens: TOKENS, botUsername: 'rig_fake_bot', chatType: 'channel' })
const ctl = http.createServer((req, res) => {
  let body = ''
  req.on('data', (c) => (body += c))
  req.on('end', () => {
    const send = (o) => { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(o)) }
    if (req.url === '/writes') return send(fake.writes().map((w) => ({ method: w.method, fields: w.fields, files: w.files, tokenLen: w.token.length })))
    if (req.url === '/all') return send(fake.requests.map((w) => ({ method: w.method, tokenTail: w.token.slice(-4) })))
    if (req.url === '/messages') return send(fake.messages)
    if (req.url === '/push') { fake.pushUpdate(JSON.parse(body)); return send({ ok: true }) }
    if (req.url === '/reset') { fake.reset(); return send({ ok: true }) }
    res.statusCode = 404; send({})
  })
})
ctl.listen(Number(process.env.FAKE_CTL || 8802), '127.0.0.1')
console.log('fake telegram on', fake.base, 'control 127.0.0.1:' + (process.env.FAKE_CTL || 8802))
