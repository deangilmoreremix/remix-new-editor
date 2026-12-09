/* global URL */
// The Beam pods behind SmartVidDownloader scale to zero quickly and carry no dead secrets.
// Run with `npm run test:vidbee-gate` (plain Node; reads the deploy files as text, nothing is deployed).
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { describe, it } from 'node:test'

const read = (name) => fs.readFileSync(new URL(name, import.meta.url), 'utf8')
const keepWarm = (source) => [...source.matchAll(/keep_warm_seconds\s*=\s*(\d+)/g)].map((m) => Number(m[1]))

describe('Beam deploy files', () => {
  for (const file of ['app.py', 'downloader_app.py']) {
    it(`${file} keeps the pod warm for two minutes at most`, () => {
      assert.deepEqual(keepWarm(read(file)), [120])
    })
  }
  it('the gate no longer asks for the VIDBEE_ALLOWED_USERS secret', () => {
    const secrets = read('app.py').match(/SECRETS\s*=\s*\[([\s\S]*?)\]/)[1]
    assert.equal(secrets.includes('"VIDBEE_ALLOWED_USERS"'), false)
    assert.ok(secrets.includes('"VIDBEE_GATE_TOKEN"'))
  })
  it('the downloader pod states its per-user limits', () => {
    const source = read('downloader_app.py')
    for (const [name, value] of [['VIDBEE_RETENTION_DAYS', '3'], ['VIDBEE_MAX_FILE_MB', '2048'], ['VIDBEE_MAX_DURATION_S', '7200'], ['VIDBEE_MAX_CONCURRENT_PER_USER', '2']]) {
      assert.match(source, new RegExp(`"${name}": "${value}"`), name)
    }
  })
})
