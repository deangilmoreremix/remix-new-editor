// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { compareVideoRoles, deriveVideoRoles, type VideoRole, type VideoRoleId } from '../../roleSuggestions'
import { VideoChangeNotice, resetVideoChangeMemory } from '../VideoChangeNotice'

const withLogoAndProduct = deriveVideoRoles({ layers: [{ kind: 'logo' }, { kind: 'productImage' }, { kind: 'headline' }], showEndCard: false })
const noProduct = deriveVideoRoles({ layers: [{ kind: 'logo' }, { kind: 'headline' }, { kind: 'cta' }], showEndCard: true })
const held = (...ids: VideoRoleId[]) => new Set<VideoRoleId>(ids)

describe('compareVideoRoles', () => {
  it('reports only what the person filled in and the new video cannot show, plus what is new', () => {
    const c = compareVideoRoles(withLogoAndProduct, noProduct, held('logo', 'product'))
    expect(c.notSupported.map((r) => r.id)).toEqual(['product'])
    expect(c.kept.map((r) => r.id)).toEqual(['logo'])
    expect(c.newlyAvailable.map((r) => r.id)).toEqual(expect.arrayContaining(['cta', 'closingScene', 'phone', 'website']))
  })
  it('does not flag a role the person never filled in', () => {
    expect(compareVideoRoles(withLogoAndProduct, noProduct, held('logo')).notSupported).toEqual([])
  })
  it('is empty when the two videos have the same roles', () => {
    const c = compareVideoRoles(noProduct, noProduct, held('logo'))
    expect(c.notSupported).toEqual([]); expect(c.newlyAvailable).toEqual([])
  })
})

describe('VideoChangeNotice', () => {
  beforeEach(() => resetVideoChangeMemory())
  afterEach(cleanup)
  const show = (url: string, roles: VideoRole[], h = held('logo', 'product')) => render(<VideoChangeNotice videoUrl={url} roles={roles} held={h} />)
  it('says nothing the first time a video is seen', () => {
    show('https://cdn.test/a.mp4', withLogoAndProduct)
    expect(screen.queryByTestId('video-change-notice')).toBeNull()
  })
  it('after a different video, names what it cannot show and what is new, and says choices are kept', () => {
    const first = show('https://cdn.test/a.mp4', withLogoAndProduct); first.unmount()
    show('https://cdn.test/b.mp4', noProduct)
    expect(screen.getByTestId('video-change-notice').textContent).toMatch(/choices are kept/)
    expect(screen.getByTestId('video-change-unsupported').textContent).toMatch(/Product photo/)
    expect(screen.getByTestId('video-change-new').textContent).toMatch(/Call to action/)
  })
  it('says nothing when the same video is shown again or nothing differs', () => {
    const a = show('https://cdn.test/a.mp4', noProduct); a.unmount()
    show('https://cdn.test/a.mp4', noProduct)
    expect(screen.queryByTestId('video-change-notice')).toBeNull()
    cleanup()
    show('https://cdn.test/c.mp4', noProduct)
    expect(screen.queryByTestId('video-change-notice')).toBeNull()
  })
})
