import { describe, expect, it } from 'vitest'
import { centroid, computeCompetitorStats, saturationScore, studyAreaKm2, type GeoPoint } from '../competitorStats'

const C = { lat: 40, lon: -75 }
// ~0.009 deg lat is 1 km
const pt = (id: string, dLatKm: number, dLonKm = 0): GeoPoint => ({ id, name: id, lat: C.lat + dLatKm / 111.32, lon: C.lon + dLonKm / (111.32 * Math.cos((C.lat * Math.PI) / 180)) })

describe('competitor stats', () => {
  it('computes study area of a circle', () => {
    expect(studyAreaKm2(C, 5)).toBeCloseTo(Math.PI * 25, 0)
  })
  it('counts, density and nearest-neighbour distance', () => {
    const s = computeCompetitorStats([pt('a', 0), pt('b', 2), pt('c', 4), pt('far', 50)], C, { radiusKm: 5 })
    expect(s.supplied).toBe(4); expect(s.inRadius).toBe(3)
    expect(s.densityPerKm2).toBeCloseTo(3 / (Math.PI * 25), 2)
    expect(s.meanNearestNeighbourKm).toBeCloseTo(2, 1)
    expect(s.perCompetitor.find((p) => p.id === 'b')?.nearestNeighbourKm).toBeCloseTo(2, 1)
  })
  it('saturation formula is shown and bounded', () => {
    const sat = saturationScore(2, 0, 2)
    expect(sat.score).toBe(100); expect(sat.label).toBe('very high')
    expect(sat.formula).toContain('0.6 x D + 0.4 x C')
    expect(saturationScore(0, null).score).toBe(20) // 0.4 * neutral 0.5
    expect(saturationScore(0, 5).score).toBe(0)
  })
  it('service-radius coverage grows with the radius and gaps are reported', () => {
    const pts = [pt('a', 3), pt('b', -3)]
    const small = computeCompetitorStats(pts, C, { radiusKm: 6, serviceRadiusKm: 1 })
    const big = computeCompetitorStats(pts, C, { radiusKm: 6, serviceRadiusKm: 5 })
    expect(big.coverageShare).toBeGreaterThan(small.coverageShare)
    expect(small.coverageShare + small.uncoveredShare).toBeCloseTo(1, 2)
    expect(small.pockets.length).toBeGreaterThan(0)
    expect(small.pockets.every((p) => p.nearestCompetitorKm > 1)).toBe(true)
  })
  it('handles no competitors and invalid coordinates', () => {
    const s = computeCompetitorStats([{ id: 'x', name: 'x', lat: NaN, lon: 0 }], C, { radiusKm: 5 })
    expect(s.inRadius).toBe(0); expect(s.meanNearestNeighbourKm).toBeNull(); expect(s.coverageShare).toBe(0)
    expect(s.caveat).toMatch(/OpenStreetMap/)
    expect(centroid([])).toBeNull()
    expect(centroid([{ lat: 0, lon: 0 }, { lat: 2, lon: 4 }])).toEqual({ lat: 1, lon: 2 })
  })
})
