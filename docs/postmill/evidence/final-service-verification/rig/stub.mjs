import https from 'node:https'
import fs from 'node:fs'
const RUN = '/tmp/claude-0/s/590833020237/scratchpad/pf10b/rig/run'
const LOG = '/tmp/claude-0/s/590833020237/scratchpad/pf10b/rig/logs/hooks.jsonl'
const feed = `<?xml version="1.0"?><rss version="2.0"><channel><title>Stub</title><link>https://hook.smartvid.test:7620/</link><description>d</description>
<item><title>First item</title><link>https://hook.smartvid.test:7620/a</link><guid>a</guid><description>Item A body text.</description><pubDate>Mon, 01 Dec 2026 10:00:00 GMT</pubDate></item>
<item><title>Second item</title><link>https://hook.smartvid.test:7620/b</link><guid>b</guid><description>Item B body text.</description><pubDate>Tue, 02 Dec 2026 10:00:00 GMT</pubDate></item></channel></rss>`
https.createServer({ key: fs.readFileSync(`${RUN}/key.pem`), cert: fs.readFileSync(`${RUN}/cert.pem`) }, (req, res) => {
  let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => {
    if (req.method === 'GET' && req.url.startsWith('/feed')) { res.writeHead(200, { 'content-type': 'application/rss+xml' }); return res.end(feed) }
    fs.appendFileSync(LOG, JSON.stringify({ t: Date.now(), method: req.method, url: req.url, headers: req.headers, body: b }) + '\n')
    res.writeHead(200, { 'content-type': 'application/json' }); res.end('{"ok":true}')
  })
}).listen(7620, '127.0.0.1', () => console.log('stub on 7620'))
