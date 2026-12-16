// @vitest-environment jsdom
/** The MP4 carries the credits of the openly licensed media it uses, as its description; no credits, no metadata. */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { exportPersonalizedVideo } from '../webExport'
import { audioCodecPresets, makeInputProps, makeStubBlob, videoCodecPresets } from './_webRendererHarness'

const mocks = vi.hoisted(() => ({
  canRenderMediaOnWeb: vi.fn(), renderMediaOnWeb: vi.fn(), getEncodableVideoCodecs: vi.fn(), getEncodableAudioCodecs: vi.fn(),
}))
vi.mock('@remotion/web-renderer', () => ({ ...mocks }))

const sent = () => (mocks.renderMediaOnWeb.mock.calls.at(-1)?.[0] as { metadata: { description?: string } | null }).metadata
const prov = (id: string, line: string) => ({ provider: 'openverse:jamendo', assetId: id, creator: 'Zed', license: 'by 4.0', creditLine: line, sourceUrl: `https://openverse.org/audio/${id}`, importedAt: '2026-12-16T10:00:00.000Z' })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.getEncodableVideoCodecs.mockImplementation(videoCodecPresets.full)
  mocks.getEncodableAudioCodecs.mockImplementation(audioCodecPresets.full)
  mocks.canRenderMediaOnWeb.mockResolvedValue({ canRender: true, issues: [] })
  mocks.renderMediaOnWeb.mockImplementation(async () => ({ getBlob: async () => makeStubBlob() }))
})

describe('export credits metadata', () => {
  it('writes the credits of used assets into the description', async () => {
    const base = makeInputProps({ audioUrl: 'https://cdn/a.mp3' })
    const input = { ...base, settings: { ...base.settings, assetProvenance: { 'https://cdn/a.mp3': prov('a1', '"Song" by Zed (CC BY 4.0)'), 'https://cdn/unused.jpg': prov('x9', '"Unused" by Y') } } }
    expect((await exportPersonalizedVideo({ inputProps: input })).ok).toBe(true)
    expect(sent()?.description).toBe('Credits:\n"Song" by Zed (CC BY 4.0) https://openverse.org/audio/a1')
  })
  it('writes no metadata when nothing needs a credit', async () => {
    await exportPersonalizedVideo({ inputProps: makeInputProps() })
    expect(sent()).toBeNull()
  })
  it('an explicit description wins, and an empty one writes none', async () => {
    const base = makeInputProps({ audioUrl: 'https://cdn/a.mp3' })
    const input = { ...base, settings: { ...base.settings, assetProvenance: { 'https://cdn/a.mp3': prov('a1', 'x') } } }
    await exportPersonalizedVideo({ inputProps: input, description: 'Custom' })
    expect(sent()?.description).toBe('Custom')
    await exportPersonalizedVideo({ inputProps: input, description: '' })
    expect(sent()).toBeNull()
  })
})
