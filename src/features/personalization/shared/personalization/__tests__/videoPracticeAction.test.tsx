// @vitest-environment jsdom
/**
 * "Practice selling this video" lives on the personalized video itself, in the
 * Simple Mode preview step — not only on the hub's active profile. The action
 * must carry the real client/profile id as `businessId`, the saved project row
 * as `videoId`, and the business name; it must never invent an id and must not
 * mutate the project or send anything over the network.
 *
 * `useDemoPersonalize` is mocked (same idiom as zz-fix-render-progress.test.tsx)
 * so the surface is driven without the real provider's persistence and I/O.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { cleanup, render, screen, fireEvent } from '@testing-library/react'

vi.mock('../DemoPersonalizeProvider', () => ({ useDemoPersonalize: vi.fn() }))
// The on-video overlay editor needs a browser-only module graph that is unrelated to this action and is already
// unavailable in this jsdom environment at HEAD (zz-fix-render-progress fails on the same OverlayEditor render).
vi.mock('../guided/OverlayEditor', () => ({ OverlayEditor: () => null }))
vi.mock('../../../../../lib/smartsalesLinks.js', async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, unknown>
  return { ...actual, openVideoPractice: vi.fn() }
})

import { openVideoPractice, videoPracticeParams } from '../../../../../lib/smartsalesLinks.js'
import { useDemoPersonalize } from '../DemoPersonalizeProvider'
import { StepPreviewApprove } from '../guided/StepPreviewApprove'

URL.createObjectURL = vi.fn(() => 'blob:http://localhost/test')
URL.revokeObjectURL = vi.fn()

const baseCtx = {
  source: {
    id: 'video-practice-test',
    title: 'Video practice test',
    mediaType: 'video',
    originalPrompt: 'p',
    sourceMedia: null,
    poster: null,
    fullPrompt: 'p',
    shortPrompt: 'p',
    sourceType: 'landing-demo',
    sourceMetadata: {},
  },
  access: 'authenticated',
  clientForm: {},
  selectedClientId: '',
  loadedProject: null,
  assets: {},
  previewSettings: {
    layout: 'business-introduction',
    layers: [],
    brandColors: { primary: '#222', secondary: '#888', accent: '#0ff' },
    aspectRatio: '16:9',
    fps: 30,
    durationInFrames: 90,
    showEndCard: false,
    width: 1280,
    height: 720,
  },
  previewVideo: null,
  updatePreviewComposition: vi.fn(),
  setPreviewLayout: vi.fn(),
  previewApproved: true,
  approvePersonalization: vi.fn(),
  createFinalVideo: vi.fn(),
  cancelExport: vi.fn(),
  apiKey: 'test-key',
  generation: { status: 'idle' },
  result: null,
  mode: null,
}

function renderStep(overrides = {}) {
  vi.mocked(useDemoPersonalize).mockReturnValue({ ...baseCtx, ...overrides } as never)
  return render(<StepPreviewApprove />)
}

const practiceButton = () => screen.getByRole('button', { name: /practice selling this video/i }) as HTMLButtonElement

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(useDemoPersonalize).mockReturnValue(baseCtx as never)
})

afterEach(cleanup)

describe('StepPreviewApprove — practice selling this video', () => {
  it('renders one action on the video and sends the real business id, project id and name', () => {
    renderStep({
      clientForm: { id: 'client_42', businessName: 'Northwind Dental' },
      selectedClientId: 'client_42',
      loadedProject: {
        id: 'project_9',
        sourceDemoId: 'video-practice-test',
        personalizedPrompt: '',
        clientId: 'client_42',
        status: 'draft',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
    })

    fireEvent.click(practiceButton())

    expect(openVideoPractice).toHaveBeenCalledTimes(1)
    const profile = vi.mocked(openVideoPractice).mock.calls[0][0]
    expect(videoPracticeParams(profile)).toEqual({
      intent: 'practice',
      source: 'video',
      businessId: 'client_42',
      videoId: 'project_9',
      businessName: 'Northwind Dental',
    })
  })

  it('falls back to the selected saved client when the form carries no id', () => {
    renderStep({
      clientForm: { businessName: 'Northwind Dental' },
      selectedClientId: 'client_saved',
      loadedProject: {
        id: 'project_9',
        sourceDemoId: 'video-practice-test',
        personalizedPrompt: '',
        clientId: 'client_saved',
        status: 'draft',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
    })

    fireEvent.click(practiceButton())

    expect(videoPracticeParams(vi.mocked(openVideoPractice).mock.calls[0][0])).toEqual({
      intent: 'practice',
      source: 'video',
      businessId: 'client_saved',
      videoId: 'project_9',
      businessName: 'Northwind Dental',
    })
  })

  it('carries the profile id as both ids when no saved project row exists yet', () => {
    renderStep({ clientForm: { id: 'client_42', businessName: 'Northwind Dental' }, selectedClientId: 'client_42', loadedProject: null })

    fireEvent.click(practiceButton())

    expect(videoPracticeParams(vi.mocked(openVideoPractice).mock.calls[0][0])).toEqual({
      intent: 'practice',
      source: 'video',
      businessId: 'client_42',
      videoId: 'client_42',
      businessName: 'Northwind Dental',
    })
  })

  it('passes a name alone when no id exists, without inventing one', () => {
    renderStep({ clientForm: { businessName: 'Only a Name' }, selectedClientId: '', loadedProject: null })

    fireEvent.click(practiceButton())

    const params = videoPracticeParams(vi.mocked(openVideoPractice).mock.calls[0][0])
    expect(params).toEqual({ intent: 'practice', source: 'video', businessName: 'Only a Name' })
    expect(params).not.toHaveProperty('businessId')
    expect(params).not.toHaveProperty('videoId')
  })

  it('disables the action with an explanation when there is no id and no name', () => {
    renderStep({ clientForm: {}, selectedClientId: '', loadedProject: null })

    const button = practiceButton()
    expect(button.disabled).toBe(true)
    expect(button.title).toMatch(/add the business/i)

    fireEvent.click(button)
    expect(openVideoPractice).not.toHaveBeenCalled()
  })

  it('leaves the project untouched: no approval, no prompt/layout write, no mutations', () => {
    const ctx = {
      ...baseCtx,
      clientForm: { id: 'client_42', businessName: 'Northwind Dental', offer: 'Free cleaning' },
      selectedClientId: 'client_42',
      loadedProject: {
        id: 'project_9',
        sourceDemoId: 'video-practice-test',
        personalizedPrompt: 'keep me',
        clientId: 'client_42',
        status: 'draft',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
    }
    const before = JSON.stringify(ctx)
    vi.mocked(useDemoPersonalize).mockReturnValue(ctx as never)
    render(<StepPreviewApprove />)

    fireEvent.click(practiceButton())

    expect(JSON.stringify(ctx)).toBe(before)
    expect(ctx.approvePersonalization).not.toHaveBeenCalled()
    expect(ctx.updatePreviewComposition).not.toHaveBeenCalled()
    expect(ctx.setPreviewLayout).not.toHaveBeenCalled()
    expect(ctx.createFinalVideo).not.toHaveBeenCalled()
  })

  it('saves a local briefing with the discovered facts (labelled discovered) and the video title before opening SmartSales', async () => {
    const { peekBriefing, clearBriefing } = await import('../../../../../lib/smartsales/briefing')
    clearBriefing()
    renderStep({
      clientForm: { id: 'client_42', businessName: 'Northwind Dental', industry: 'Dentist', website: 'https://northwind.example' },
      selectedClientId: 'client_42',
      discoveredProfile: { services: [{ name: 'Whitening' }], about_text: 'Family dentist since 1999' },
      discoveredAssets: [{ rejected: false }, { rejected: true }],
    })

    fireEvent.click(practiceButton())

    const saved = peekBriefing()
    expect(saved).toMatchObject({ source: 'video', businessName: 'Northwind Dental', videoTitle: 'Video practice test' })
    const facts = saved!.facts
    expect(facts.some((f) => /Whitening/.test(f.text) && f.provenance === 'discovered')).toBe(true)
    expect(facts.every((f) => f.provenance === 'discovered' || f.provenance === 'assumed')).toBe(true)
    expect(openVideoPractice).toHaveBeenCalledTimes(1)
    clearBriefing()
  })
})
