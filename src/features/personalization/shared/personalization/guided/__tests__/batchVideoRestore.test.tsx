// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'

const h = vi.hoisted(() => ({ stores: new Map<string, unknown>() }))

vi.mock('../../localAI/batch/BatchPersonalizationQueue', async () => {
  const real = await vi.importActual<typeof import('../../localAI/batch/BatchPersonalizationQueue')>('../../localAI/batch/BatchPersonalizationQueue')
  // one shared in-memory store per batch id, so a "reload" (a new panel) can read what the earlier one saved
  return { ...real, idbQueueStore: (id: string) => ({ async load() { return (h.stores.get(id) as never) ?? null }, async save(x: unknown) { h.stores.set(id, JSON.parse(JSON.stringify(x))) }, async clear() { h.stores.delete(id) } }) }
})
vi.mock('../../localAI/batch/speechBatch', async () => {
  const real = await vi.importActual<typeof import('../../localAI/batch/speechBatch')>('../../localAI/batch/speechBatch')
  return { ...real, idbBlobStore: () => ({ async get() { return new Blob(['v']) }, async put() {}, async del() {} }) }
})
vi.mock('../../localAI/voice/useLocalVoice', () => ({ useLocalVoice: () => ({ engine: null, state: { consent: true }, ensure: async () => ({}) }) }))
vi.mock('../../../../../../lib/contactStore.js', () => ({ listProfiles: () => [] }))

import { BatchTalkingPhotoPanel } from '../BatchTalkingPhotoPanel'

beforeEach(() => { h.stores.clear(); localStorage.clear() })
afterEach(cleanup)

describe('BatchTalkingPhotoPanel after a reload', () => {
  it('brings back the finished videos of the last batch and says an unfinished one was interrupted', async () => {
    localStorage.setItem('pz-batchvideo-id', 'video-abc')
    h.stores.set('video-abc', { version: 1, state: 'running', jobs: [
      { id: 'j1', recordId: 'r1', label: 'Ada Roofing', status: 'done', attempts: 1, result: { videoKey: 'k1' } },
      { id: 'j2', recordId: 'r2', label: 'Zed Plumbing', status: 'running', attempts: 1 },
    ] })
    render(<BatchTalkingPhotoPanel />)
    fireEvent.click(screen.getByTestId('batchvideo-toggle'))
    await waitFor(() => expect(screen.getAllByTestId('batchvideo-job')).toHaveLength(2))
    const [done, interrupted] = screen.getAllByTestId('batchvideo-job')
    expect(done.textContent).toContain('Ada Roofing')
    expect(done.querySelector('[data-testid="batchvideo-save"]')).toBeTruthy() // the finished video can still be saved
    expect(interrupted.getAttribute('data-status')).toBe('queued') // restored as not finished; it is not silently re-run
  })

  it('shows nothing when no earlier batch was remembered', async () => {
    render(<BatchTalkingPhotoPanel />)
    fireEvent.click(screen.getByTestId('batchvideo-toggle'))
    await new Promise((r) => setTimeout(r, 30))
    expect(screen.queryAllByTestId('batchvideo-job')).toHaveLength(0)
  })
})
