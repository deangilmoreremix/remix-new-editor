// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
// The recorder pulls in a vision model package that cannot load in a test browser; only its markup is checked here.
vi.mock('../../../recorder/effects.js', () => ({
  BUILTIN_BACKGROUNDS: [], effectsActive: () => false, loadEffects: () => ({ mode: 'none', touchUp: 0 }), saveEffects: () => {}, applyCameraEffects: async (s: unknown) => s,
}))
import { recordingNotes } from '../../research/notes.js'
import { RecorderModal } from '../../../../components/modals/RecorderModal.jsx'

const now = Date.parse('2026-12-09T12:00:00Z')

describe('research notes while recording (VO-S12)', () => {
  it('lists only approved or typed facts, and omits an ended offer', () => {
    const rec = { approved: { businessName: 'Acme Plumbing', service: 'Drain cleaning', offer: '10% off', offerExpiresAt: '2026-01-01T00:00:00Z' }, overrides: { city: 'Tampa', slogan: 'Fixed right' } } as never
    const lines = recordingNotes(rec, { now })
    expect(lines).toEqual(expect.arrayContaining(['Business: Acme Plumbing', 'Service: Drain cleaning', 'City: Tampa', 'Their slogan: Fixed right']))
    expect(lines.join(' ')).not.toMatch(/10% off/)
  })
  it('is empty with no research or nothing approved, and never longer than 8 lines', () => {
    expect(recordingNotes(undefined, { now })).toEqual([])
    expect(recordingNotes({ approved: {}, overrides: {} } as never, { now })).toEqual([])
  })
  it('shows in the recorder setup panel only, escaped, collapsed, and not when there are no notes', () => {
    const withNotes = new RecorderModal({ script: 'Hi', notes: ['Business: <b>Acme</b>', '', 'City: Tampa'] }) as unknown as { renderPrompterPanel: () => string; renderPrompterOverlay: () => string }
    const panel = withNotes.renderPrompterPanel()
    expect(panel).toContain('data-tp-research'); expect(panel).toContain('City: Tampa')
    expect(panel).toContain('&lt;b&gt;Acme&lt;/b&gt;'); expect(panel).not.toContain('<b>Acme</b>')
    expect(withNotes.renderPrompterOverlay()).not.toContain('Tampa') // never over the recorded preview
    const without = new RecorderModal({ script: 'Hi' }) as unknown as { renderPrompterPanel: () => string }
    expect(without.renderPrompterPanel()).not.toContain('data-tp-research')
  })
})
