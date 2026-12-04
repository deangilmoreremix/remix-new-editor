// [host patch] lib/host-idle.ts: an idle SmartVid tab stops reaching the server until the person does something.
// Plain Node (type stripping): part of `npm run test:vidbee-gate` at the repository root.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

const { createIdleTracker, hasWorkingDownloads, IDLE_AFTER_MS, IDLE_STREAM_EVENT, shouldRefresh, watchActivity } =
  await import('../src/lib/host-idle.ts')

const clock = () => {
  let t = 1_000
  return { now: () => t, advance: (ms) => { t += ms } }
}

class FakeTarget {
  listeners = new Map()
  visibilityState = 'visible'
  addEventListener (type, fn) { this.listeners.set(type, fn) }
  removeEventListener (type) { this.listeners.delete(type) }
  fire (type) { this.listeners.get(type)?.() }
}

describe('idle tracker', () => {
  it('matches the gate: 10 minutes and the smartvid-idle event', () => {
    assert.equal(IDLE_AFTER_MS, 600_000)
    assert.equal(IDLE_STREAM_EVENT, 'smartvid-idle')
  })
  it('goes idle after 10 minutes without activity and wakes on the next one', () => {
    const c = clock()
    const tracker = createIdleTracker(c.now)
    const seen = []
    tracker.subscribe((awake) => seen.push(awake))
    c.advance(IDLE_AFTER_MS - 1)
    tracker.check()
    assert.equal(tracker.isAwake(), true)
    c.advance(1)
    tracker.check()
    assert.equal(tracker.isAwake(), false)
    tracker.check()
    tracker.touch()
    assert.equal(tracker.isAwake(), true)
    assert.deepEqual(seen, [false, true])
  })
  it('sleeps when the server ends an idle stream, even if the person was active a moment ago', () => {
    const c = clock()
    const tracker = createIdleTracker(c.now)
    tracker.touch()
    tracker.sleep()
    assert.equal(tracker.isAwake(), false)
    c.advance(60_000)
    tracker.check()
    assert.equal(tracker.isAwake(), false, 'only activity wakes it, never the clock')
    tracker.touch()
    assert.equal(tracker.isAwake(), true)
  })
  it('stops calling a listener after unsubscribe', () => {
    const tracker = createIdleTracker(clock().now)
    let calls = 0
    const off = tracker.subscribe(() => { calls++ })
    off()
    tracker.sleep()
    assert.equal(calls, 0)
  })
})

describe('page wiring', () => {
  it('activity wakes, a hidden tab sleeps, the timer checks the clock, and cleanup removes it all', () => {
    const c = clock()
    const tracker = createIdleTracker(c.now)
    const win = new FakeTarget()
    const doc = new FakeTarget()
    let tick = null
    let cleared = false
    const stop = watchActivity(tracker, win, doc, (fn, ms) => { tick = fn; assert.equal(ms, 30_000); return 7 }, (id) => { cleared = id === 7 })

    doc.visibilityState = 'hidden'
    doc.fire('visibilitychange')
    assert.equal(tracker.isAwake(), false)
    win.fire('pointerdown')
    assert.equal(tracker.isAwake(), true)

    c.advance(IDLE_AFTER_MS)
    tick()
    assert.equal(tracker.isAwake(), false)
    win.fire('keydown')
    assert.equal(tracker.isAwake(), true)

    stop()
    assert.equal(win.listeners.size, 0)
    assert.equal(doc.listeners.size, 0)
    assert.equal(cleared, true)
  })
})

describe('background refreshes', () => {
  it('run while the page is awake or a download is still running, and not otherwise', () => {
    assert.equal(shouldRefresh(true, false), true)
    assert.equal(shouldRefresh(false, true), true)
    assert.equal(shouldRefresh(false, false), false)
  })
  it('count pending, downloading and processing downloads as running', () => {
    assert.equal(hasWorkingDownloads([{ status: 'completed' }, { status: 'error' }, { status: 'cancelled' }, {}]), false)
    for (const status of ['pending', 'downloading', 'processing']) {
      assert.equal(hasWorkingDownloads([{ status: 'completed' }, { status }]), true, status)
    }
  })
})
