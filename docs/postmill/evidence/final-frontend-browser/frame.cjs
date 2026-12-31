// frame-ancestors, in a real browser: embed the Postmill /auth page from allowed and disallowed parent origins.
const { launch, newCtx, shot, PM, fs, R } = require('./lib.cjs')
;(async () => {
  const { chromium } = require('/opt/node22/lib/node_modules/playwright'); const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--host-resolver-rules=MAP *.test 127.0.0.1', '--ignore-certificate-errors', '--no-sandbox', '--no-proxy-server', '--disable-features=LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests,PrivateNetworkAccessChecks'] }); const ctx = await newCtx(b); const out = []
  const cases = [
    ['https://app.smartvid.test:8602', true], ['https://go.smartvid.test:8603', true],
    ['https://evil.smartvid.test:8602', false], ['https://app.smartvid.test:9999', false], ['http://app.smartvid.test:8602', false], ['https://smartvid.test:8602', false], ['https://app.smartvid.app', false],
  ]
  for (const [origin, expectAllowed] of cases) {
    const p = await ctx.newPage(); const logs = []
    p.on('console', (m) => logs.push(m.text().slice(0, 200)))
    await p.route(origin + '/embed', (r) => r.fulfill({ status: 200, contentType: 'text/html', body: `<iframe id=f src="${PM}/auth" style="width:900px;height:600px"></iframe>` }))
    await p.goto(origin + '/embed').catch((e) => logs.push('goto ' + e.message.slice(0, 80))); await p.waitForTimeout(3500)
    const fr = p.frames().find((x) => x !== p.mainFrame())
    const url = fr?.url() || null; const rendered = !!fr && /social\.smartvid\.test/.test(url)
    let sample = null; if (rendered) sample = (await fr.evaluate(() => document.body.innerText).catch(() => '')).replace(/\n+/g, ' | ').slice(0, 80)
    const refused = logs.find((l) => /frame-ancestors|Refused to frame/i.test(l)) || null
    out.push({ parentOrigin: origin, expected: expectAllowed ? 'framed' : 'blocked', frameUrl: url && url.replace(/\?.*/, ''), framed: rendered, sample, refused: refused && refused.replace(/https?:\/\/\S+/g, (u) => u.slice(0, 60)), result: rendered === expectAllowed ? 'PASS' : 'FAIL' })
    if (origin.startsWith('https://app.smartvid.test:8602') || origin.includes('evil')) await shot(p, 'S14-frame-' + (expectAllowed ? 'allowed' : 'blocked'))
    await p.close()
  }
  console.log(JSON.stringify(out, null, 1)); fs.writeFileSync(R + '/frame-results.json', JSON.stringify(out, null, 1)); await b.close()
})()
