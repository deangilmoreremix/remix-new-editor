// @vitest-environment jsdom
/**
 * Package 2.2. The product or service a customer features reaches every place that reads "the item this video is about": the plan, the role
 * suggestions, the photo suggestions, the spoken variables, the translation variables and the footage recommendation. The form's product/service
 * field is often an auto-filled list of everything the site sells, so a featured item has to win over it everywhere, and never leak the other item.
 */
import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import fixture from './fixtures/cedar-furniture-worker.json'
import { normalizeBeamResult } from '../../../../../../netlify/functions/_personalization/src/server/discoveryBeamPoll'
import { combineSameSite } from '../profileMerge'
import { sanitizeProfile } from '../savedProfile'
import { buildPlan } from '../personalizationPlan'
import { deriveVideoRoles, suggestForRoles } from '../roleSuggestions'
import { discoveredVariables, voiceoverVariables } from '../profileSuggestions'
import { featuredItemNames, firstFeaturedItem, setPlanSelection, withFeaturedItem } from '../planUiStore'
import { SuggestedReplacementsPanel } from '../SuggestedReplacementsPanel'
import type { BeamBusinessProfile } from '../beamProfileContent'
import type { DiscoveredAsset } from '../types'

const server = normalizeBeamResult(fixture as never)!
const profile = sanitizeProfile(JSON.parse(JSON.stringify(combineSameSite(null, server.businessProfile as BeamBusinessProfile))))!
const assets = (server.discoveredAssets as DiscoveredAsset[]).map((a) => ({ ...a }))
const roles = deriveVideoRoles({ layers: [{ kind: 'logo' }, { kind: 'productImage' }, { kind: 'headline' }, { kind: 'offer' }, { kind: 'cta' }], showEndCard: true, hasVoiceover: true })
const form = { businessName: 'Cedar Furniture', productService: 'Walnut desk, Oak shelf, Furniture assembly' }   // what the site auto-fills: everything it sells
const oak = { products: ['Oak shelf'], services: [] as string[] }
const none = { products: [] as string[], services: [] as string[] }
const colors = { cyan: '#0ff', muted: '#999', border: '#333' }

beforeEach(() => { setPlanSelection(none) })
afterEach(() => { cleanup(); setPlanSelection(none) })

describe('the helper', () => {
  it('a featured item wins over the form, products first; nothing featured leaves the form alone', () => {
    expect(featuredItemNames({ products: ['Oak shelf', 'Walnut desk'], services: ['Furniture assembly'] }, form.productService)).toBe('Oak shelf, Walnut desk, Furniture assembly')
    expect(featuredItemNames(none, form.productService)).toBe(form.productService)
    expect(featuredItemNames(none, '  ')).toBeUndefined()
    expect(firstFeaturedItem({ products: ['Oak shelf', 'Walnut desk'], services: [] }, 'x')).toBe('Oak shelf')
    expect(withFeaturedItem(form, none)).toBe(form)
    expect(withFeaturedItem(form, oak)).toEqual({ ...form, productService: 'Oak shelf' })
  })
})

describe('the featured item reaches every consumer, and the other item reaches none', () => {
  const ctx = (selection: { products: string[]; services: string[] }) => ({
    assets, profile, client: withFeaturedItem(form, selection), roles, slots: { product: 2, service: 1 }, placed: {}, showEndCard: false, selection,
    discoveredColors: { primary: '#5b3a1e', accent: '#d9a441' }, now: new Date('2026-12-10'),
  })
  it('the plan: the shelf’s own photos become its scenes and no copy names the desk', () => {
    const plan = buildPlan(ctx(oak))
    const scenes = plan.filter((i) => i.id.startsWith('products.scene'))
    expect(scenes.length).toBeGreaterThan(0)
    for (const s of scenes) expect(JSON.stringify(s)).not.toMatch(/desk/i)
    expect(JSON.stringify(plan.filter((i) => i.id.startsWith('text.') || i.id.startsWith('cta.')))).not.toMatch(/Walnut|420/)
  })
  it('role suggestions: the product photo suggested for the video is the shelf’s', () => {
    const rows = suggestForRoles(roles, { assets, profile, client: withFeaturedItem(form, oak), placed: {}, brandColors: undefined })
    const text = JSON.stringify(rows)
    expect(text).toMatch(/oak/i)
    expect(text).not.toMatch(/walnut-desk|desk\.jpg/i)
  })
  it('spoken and translated variables: the shelf’s price and purchase link, not the desk’s', () => {
    const c = withFeaturedItem(form, oak)
    expect(discoveredVariables(profile, c)).toMatchObject({ price: 'USD 89.00', bookingUrl: 'https://cedar.example/buy/oak-shelf' })
    expect(JSON.stringify(voiceoverVariables(profile, c, new Date('2026-12-10')))).not.toMatch(/Walnut|420/)
  })
})

describe('the panels read the featured item from the same place', () => {
  it('Suggested replacements: with the shelf featured, its photo is the one suggested for products, not the desk', () => {
    setPlanSelection(oak)
    render(<SuggestedReplacementsPanel assets={assets} profile={profile} client={form} onUseAsset={vi.fn()} onUseText={vi.fn()} colors={colors} />)
    const shown = Array.from(document.querySelectorAll('img')).map((i) => i.getAttribute('src') ?? '')
    const firstProduct = shown.find((s) => /desk|shelf/.test(s))
    expect(firstProduct).toMatch(/shelf/)
  })
})

describe('the footage recommendation follows the featured item', () => {
  it('with the shelf featured, the suggested clip is the shelf’s own, though the form lists the desk first', async () => {
    vi.resetModules()
    vi.doMock('../DemoPersonalizeProvider', () => ({
      useDemoPersonalize: () => ({ clientForm: form, previewVideo: null, setPreviewVideo: vi.fn(), approvedFootage: [], setApprovedFootage: vi.fn(), previewSettings: {} }),
    }))
    const { DiscoveredVideosPanel } = await import('../guided/DiscoveredVideosPanel')
    const { setPlanSelection: set } = await import('../planUiStore')
    set(oak)
    render(<DiscoveredVideosPanel profile={profile} />)
    const text = document.body.textContent ?? ''
    expect(text).toMatch(/Suggested: Oak shelf demo/)
    expect(text).not.toMatch(/Suggested: Walnut desk/)
    cleanup(); set(none)
    render(<DiscoveredVideosPanel profile={profile} />)
    expect(document.body.textContent ?? '').toMatch(/Suggested: Walnut desk demonstration|Walnut desk/)       // nothing featured: the form's first item, as before
    vi.doUnmock('../DemoPersonalizeProvider')
  })
})
