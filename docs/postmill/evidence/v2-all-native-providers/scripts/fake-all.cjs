// RIG ONLY (never shipped): one local fake server for every newly enabled provider family. Answers the minimum each adapter reads.
// Control: GET /__rig/all (every request, secrets masked), POST /__rig/reset. Reached by the BUILT backend only through preload.cjs.
const http = require('http')
const PORT = Number(process.env.RIG_FAKE_PORT || 8820)
let log = []
let seq = 2000
const send = (res, status, body, type = 'application/json') => { res.writeHead(status, { 'content-type': type }); res.end(typeof body === 'string' ? body : JSON.stringify(body)) }
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3])
http.createServer((req, res) => {
  const chunks = []
  req.on('data', (c) => chunks.push(c))
  req.on('end', () => {
    const body = Buffer.concat(chunks).toString('utf8')
    const url = req.url || '/'
    const path = url.split('?')[0]
    if (path === '/__rig/all') return send(res, 200, log)
    if (path === '/__rig/reset') { log = []; return send(res, 200, { ok: true }) }
    const auth = String(req.headers.authorization || req.headers['api-key'] || req.headers['x-api-key'] || '')
    log.push({ method: req.method, url, auth: auth.slice(0, 22), ctype: String(req.headers['content-type'] || '').slice(0, 40), body: body.slice(0, 700) })
    const m = req.method
    // static media
    if (m === 'GET' && path === '/files/a.png') { res.writeHead(200, { 'content-type': 'image/png' }); return res.end(PNG) }
    // Misskey / Sharkey
    if (m === 'POST' && path === '/api/meta') return send(res, 200, { version: '2024.5.0', name: 'fake' })
    if (m === 'POST' && /^\/api\/miauth\/[^/]+\/check$/.test(path)) return send(res, 200, { ok: true, token: 'FAKE_MISSKEY_TOKEN_0123456789abcdef', user: { id: '9' + path.split('/')[3].replace(/[^A-Za-z0-9]/g, '').slice(0, 12), username: 'tester', name: 'Tester', avatarUrl: 'https://cdn.example.test/a.png' } })
    if (m === 'POST' && path === '/api/drive/files/create') return send(res, 200, { id: 'drive' + ++seq })
    if (m === 'POST' && path === '/api/notes/create') { let b = {}; try { b = JSON.parse(body) } catch {} return send(res, 200, { createdNote: { id: 'note' + ++seq, text: b.text, replyId: null } }) }
    // Pixelfed (and any Mastodon-API shape)
    if (m === 'GET' && path === '/api/v1/accounts/verify_credentials') return send(res, 200, { id: '42', username: 'tester', display_name: 'Tester', avatar: 'https://cdn.example.test/a.png' })
    if (m === 'POST' && path === '/api/v1/media') return send(res, 200, { id: String(++seq), type: 'image' })
    if (m === 'POST' && path === '/api/v1/statuses') return send(res, 200, { id: String(++seq), url: 'https://pixelfed.example/p/' + seq })
    // WordPress
    if (m === 'GET' && path === '/wp-json/wp/v2/users/me') return send(res, 200, { id: 7, name: 'Editor', avatar_urls: { 96: 'https://cdn.example.test/a.png' } })
    if (m === 'POST' && path === '/wp-json/wp/v2/media') return send(res, 201, { id: ++seq })
    if (m === 'POST' && path === '/wp-json/wp/v2/posts') return send(res, 201, { id: ++seq, link: 'https://site.example/hello-world/' })
    if (m === 'GET' && path === '/wp-json/wp/v2/types') return send(res, 200, { post: { rest_base: 'posts', name: 'Posts' } })
    // Matrix
    if (m === 'GET' && path === '/_matrix/client/v3/account/whoami') return send(res, 200, { user_id: '@bot:matrix.example' })
    if (m === 'PUT' && path.startsWith('/_matrix/client/v3/rooms/')) return send(res, 200, { event_id: `$evt${++seq}:matrix.example` })
    if (m === 'POST' && path === '/_matrix/media/v3/upload') return send(res, 200, { content_uri: 'mxc://matrix.example/abc123' })
    // Discourse
    if (m === 'GET' && path === '/session/current.json') return send(res, 200, { current_user: { id: 3, username: 'smartsocial', name: 'Smart Social', avatar_template: '/user_avatar/x/smartsocial/{size}/5.png' } })
    if (m === 'POST' && path === '/uploads.json') return send(res, 200, { id: 9, short_url: 'upload://abcCat.png', original_filename: 'cat.png', width: 800, height: 600 })
    if (m === 'POST' && path === '/posts.json') return send(res, 200, { id: ++seq, topic_id: seq, topic_slug: 'a-forum-topic', post_number: 1 })
    // Dev.to
    if (m === 'GET' && path === '/api/users/me') return send(res, 200, { id: 11, username: 'author', name: 'Author', profile_image: 'https://cdn.example.test/a.png' })
    if (m === 'POST' && path === '/api/articles') return send(res, 201, { id: ++seq, url: 'https://dev.to/author/a-title-1abc' })
    // Medium
    if (m === 'GET' && path === '/v1/me') return send(res, 200, { data: { id: 'u1abc', username: 'author', name: 'Author', imageUrl: 'https://cdn.example.test/a.png' } })
    if (m === 'POST' && /^\/v1\/(users|publications)\/[^/]+\/posts$/.test(path)) return send(res, 201, { data: { id: 'art' + ++seq, url: 'https://medium.com/@author/a-title-art' } })
    if (m === 'GET' && /^\/v1\/users\/[^/]+\/publications$/.test(path)) return send(res, 200, { data: [{ id: 'pub1', name: 'Pub One' }] })
    // Hashnode GraphQL
    if (m === 'POST' && path === '/') {
      let q = ''; try { q = String(JSON.parse(body).query || '') } catch {}
      if (q.includes('publishPost')) return send(res, 200, { data: { publishPost: { post: { id: 'post' + ++seq, url: 'https://blog.example.test/a-title' } } } })
      if (q.includes('publications')) return send(res, 200, { data: { me: { publications: { edges: [{ node: { id: 'pub1', title: 'Pub' } }] } } } })
      return send(res, 200, { data: { me: { id: 'u1', name: 'Author', username: 'author', profilePicture: 'https://cdn.example.test/a.png' } } })
    }
    // LINE
    if (m === 'GET' && path === '/v2/bot/info') return send(res, 200, { userId: 'Ubot0123', displayName: 'Shop', basicId: '@shop', pictureUrl: 'https://cdn.example.test/p.png' })
    if (m === 'POST' && path === '/v2/bot/message/broadcast') return send(res, 200, {})
    if (m === 'GET' && path === '/v2/bot/insight/followers') return send(res, 200, { status: 'ready', followers: 12 })
    send(res, 404, { error: 'unknown ' + m + ' ' + path })
  })
}).listen(PORT, '127.0.0.1', () => console.log('fake-all on', PORT))
