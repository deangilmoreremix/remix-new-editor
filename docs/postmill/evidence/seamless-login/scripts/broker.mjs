// Runs the repo's REAL broker handler (services/postmill/broker/src/server.mjs) with the local env.
import { createServer } from 'node:http'
import fs from 'node:fs'
const { loadConfig, createHandler } = await import(process.env.BROKER_SRC || '/home/user/remix-new-editor/services/postmill/broker/src/server.mjs')
const keys = JSON.parse(fs.readFileSync('/tmp/pm-e2e/run/hostkeys.json', 'utf8'))
process.env.SSO_HOST_APPS = JSON.stringify({
  smartvid: { publicKeyPem: keys.smartvid.pub, label: 'SmartVideo AI', home: 'https://app.smartvid.test:5602' },
  go: { publicKeyPem: keys.go.pub, label: 'SmartVideo GO AI', home: 'https://go.smartvid.test:5603' },
})
const config = loadConfig()
createServer(createHandler(config)).listen(5610, '127.0.0.1', () => console.log('broker on 5610 (secureCookie=' + config.secureCookie + ')'))
