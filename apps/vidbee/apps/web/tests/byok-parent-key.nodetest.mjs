// [host patch] lib/byok-key.ts: the embedding page's OpenAI key is believed only from the parent window and ?parent= origin.
// Plain Node (type stripping): part of `npm run test:vidbee-gate` at the repository root.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

const { keyFromParentMessage, PARENT_KEY_MESSAGE, openAiHeaders } = await import('../src/lib/byok-key.ts')

const parent = {}
const origin = 'https://smartvid.app'
const msg = (over = {}) => ({ source: parent, origin, data: { type: PARENT_KEY_MESSAGE, key: 'sk-test-12345678' }, ...over })

describe('keyFromParentMessage', () => {
  it('accepts the key from the parent window and the named origin', () => {
    assert.equal(keyFromParentMessage(msg(), parent, origin), 'sk-test-12345678')
  })
  it('ignores another window, another origin, or no ?parent= origin', () => {
    assert.equal(keyFromParentMessage(msg({ source: {} }), parent, origin), null)
    assert.equal(keyFromParentMessage(msg({ origin: 'https://evil.example' }), parent, origin), null)
    assert.equal(keyFromParentMessage(msg(), parent, ''), null)
  })
  it('ignores other message types', () => {
    assert.equal(keyFromParentMessage(msg({ data: { type: 'x', key: 'sk-test-12345678' } }), parent, origin), null)
    assert.equal(keyFromParentMessage(msg({ data: null }), parent, origin), null)
  })
  it('turns an empty, non-string or malformed key into "" (clears it)', () => {
    for (const key of ['', '   ', 42, 'bad key with spaces', 'short']) {
      assert.equal(keyFromParentMessage(msg({ data: { type: PARENT_KEY_MESSAGE, key } }), parent, origin), '')
    }
  })
})

describe('openAiHeaders outside a frame', () => {
  it('is empty with no stored key (no window in Node)', () => {
    assert.deepEqual(openAiHeaders(), {})
  })
})
