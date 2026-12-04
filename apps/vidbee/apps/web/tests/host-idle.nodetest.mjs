// [host patch] lib/host-idle.ts: an idle SmartVid tab stops reaching the server until the person does something.
// Plain Node (type stripping): part of `npm run test:vidbee-gate` at the repository root.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

const { createIdleTracker, hasWorkingDownloads, IDLE_AFTER_MS, IDLE_STREAM_EVENT, keepStreamAcrossIdle, shouldRefresh, watchActivity } =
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

  it('a tab that loads hidden (restored, opened in the background) starts asleep and wakes when shown', () => {
    const tracker = createIdleTracker(clock().now)
    const doc = new FakeTarget()
    doc.visibilityState = 'hidden'
    watchActivity(tracker, new FakeTarget(), doc, () => 1, () => undefined)
    assert.equal(tracker.isAwake(), false)
    doc.visibilityState = 'visible'
    doc.fire('visibilitychange')
    assert.equal(tracker.isAwake(), true)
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
  it('do not count a paused download, which the API reports as pending but waits for the person', () => {
    // As apps/api projects it: legacyDownloadStatusOf('paused') === 'pending', internalStatus and subStatus kept.
    assert.equal(hasWorkingDownloads([{ status: 'pending', internalStatus: 'paused', subStatus: 'paused' }]), false)
    assert.equal(hasWorkingDownloads([{ status: 'pending', subStatus: 'paused' }]), false)
    assert.equal(hasWorkingDownloads([{ status: 'pending', internalStatus: 'paused' }]), false)
    for (const internalStatus of ['queued', 'running', 'processing', 'retry-scheduled']) {
      assert.equal(hasWorkingDownloads([{ status: 'pending', internalStatus }]), true, internalStatus)
    }
    for (const internalStatus of ['completed', 'failed', 'cancelled']) {
      assert.equal(hasWorkingDownloads([{ status: 'pending', internalStatus }]), false, internalStatus)
    }
  })
})

describe('live streams ended by the gate for idleness', () => {
  class FakeSource {
    listeners = new Map()
    closed = false
    addEventListener (type, fn) { this.listeners.set(type, fn) }
    close () { this.closed = true }
    fire (type) { this.listeners.get(type)?.() }
  }

  it('close on smartvid-idle and reopen a fresh stream on the next activity, as often as needed', () => {
    const tracker = createIdleTracker(clock().now)
    const opened = []
    let closedForIdle = 0
    const stop = keepStreamAcrossIdle(tracker, () => { const s = new FakeSource(); opened.push(s); return s }, () => { closedForIdle++ })
    assert.equal(opened.length, 1)

    opened[0].fire(IDLE_STREAM_EVENT)
    assert.equal(opened[0].closed, true)
    assert.equal(closedForIdle, 1)
    assert.equal(tracker.isAwake(), false)
    assert.equal(opened.length, 1, 'nothing reconnects until the person does something')

    tracker.touch()
    assert.equal(opened.length, 2)
    assert.equal(opened[1].closed, false)
    tracker.touch()
    assert.equal(opened.length, 2, 'activity while connected opens nothing more')

    opened[1].fire(IDLE_STREAM_EVENT)
    tracker.touch()
    assert.equal(opened.length, 3)

    stop()
    assert.equal(opened[2].closed, true)
    tracker.sleep()
    tracker.touch()
    assert.equal(opened.length, 3, 'nothing reopens after stop')
  })

  it('does not open a second stream when the page wakes for another reason while connected', () => {
    const tracker = createIdleTracker(clock().now)
    const opened = []
    const stop = keepStreamAcrossIdle(tracker, () => { const s = new FakeSource(); opened.push(s); return s })
    tracker.sleep() // a hidden tab, not the gate
    tracker.touch()
    assert.equal(opened.length, 1)
    assert.equal(opened[0].closed, false)
    stop()
  })
})
