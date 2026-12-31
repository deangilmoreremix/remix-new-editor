// Runs the repo's REAL broker (services/postmill/broker/src/server.mjs) exactly as its main block does: real config loader, real Redis replay guards.
import { createServer } from 'node:http'
import fs from 'node:fs'
const { loadConfig, createHandler, replayGuardsFromEnv } = await import(process.env.BROKER_SRC)
const keys = JSON.parse(fs.readFileSync(`${process.env.RUN}/hostkeys.json`, 'utf8'))
process.env.SSO_HOST_APPS = JSON.stringify({
  smartvid: { publicKeyPem: keys.smartvid.pub, label: 'SmartVideo AI', home: 'https://app.smartvid.test:6602/' },
  go: { publicKeyPem: keys.go.pub, label: 'SmartVideo GO AI', home: 'https://go.smartvid.test:6603/' },
})
const { store, ...guards } = replayGuardsFromEnv()
const config = { ...loadConfig(), ...guards }
createServer(createHandler(config)).listen(6610, '127.0.0.1', () => console.log('broker on 6610, replay store:', store, 'secureCookie=' + config.secureCookie))
