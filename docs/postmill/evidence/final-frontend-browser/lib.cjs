process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0'
const { chromium } = require('/opt/node22/lib/node_modules/playwright')
const fs = require('fs'), { execSync } = require('child_process')
const R = '/tmp/claude-0/s/590833020237/scratchpad/fe-run'
const SHOTS = '/tmp/claude-0/s/590833020237/scratchpad/fe-shots'
const PM = 'https://social.smartvid.test:8601'
const HOSTS = { smartvid: 'https://app.smartvid.test:8602', go: 'https://go.smartvid.test:8603' }
const sql = (s) => execSync(`/usr/lib/postgresql/16/bin/psql -h 127.0.0.1 -p 5744 -U postgres -d fe -At -F '|' -c ${JSON.stringify('set search_path=postmill; ' + s)}`).toString().trim().split('\n').filter((l) => l && l !== 'SET').join('\n')
const launch = () => chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--host-resolver-rules=MAP *.test 127.0.0.1', '--ignore-certificate-errors', '--no-sandbox', '--no-proxy-server'] })
const newCtx = (b) => b.newContext({ ignoreHTTPSErrors: true, viewport: { width: 1280, height: 860 }, deviceScaleFactor: 1 })
const shot = (page, name, opts = {}) => page.screenshot({ path: `${SHOTS}/${name}.png`, ...opts })
module.exports = { chromium, fs, R, SHOTS, PM, HOSTS, sql, launch, newCtx, shot }
