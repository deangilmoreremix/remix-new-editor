/**
 * Competitor statistics from businesses already found (OpenStreetMap via Overpass). Pure functions on
 * coordinates, using @turf for geometry. Every number here is an ESTIMATE: OpenStreetMap is volunteer-mapped,
 * so it under-counts some areas and trades, and a business with no coordinates is not counted.
 */
import circle from '@turf/circle'
import area from '@turf/area'
import distance from '@turf/distance'
import { point } from '@turf/helpers'

export interface GeoPoint { id: string; name: string; lat: number; lon: number }
export interface LatLon { lat: number; lon: number }

export interface SaturationScore {
  /** 0..100, higher = more crowded. An estimate, not a measurement. */
  score: number
  label: 'low' | 'moderate' | 'high' | 'very high'
  densityComponent: number
  clusterComponent: number
  /** The exact formula, with the numbers filled in, shown to the user next to the score. */
  formula: string
  refDensityPerKm2: number
}

export interface OpportunityPocket { lat: number; lon: number; nearestCompetitorKm: number }

export interface CompetitorStats {
  center: LatLon
  radiusKm: number
  serviceRadiusKm: number
  /** Points with usable coordinates / points supplied. */
  considered: number
  supplied: number
  /** Competitors inside the study circle. */
  inRadius: number
  studyAreaKm2: number
  densityPerKm2: number
  /** Mean distance from each competitor to its closest competitor (km); null with fewer than 2. */
  meanNearestNeighbourKm: number | null
  /** Clark-Evans ratio: observed / expected mean NN distance for random placement (<1 clustered, ~1 random, >1 spread). */
  clarkEvansRatio: number | null
  saturation: SaturationScore
  /** Share (0..1) of the study area within the service radius of at least one competitor (grid-sampled). */
  coverageShare: number
  uncoveredShare: number
  pockets: OpportunityPocket[]
  perCompetitor: Array<{ id: string; name: string; distanceFromCenterKm: number; nearestNeighbourKm: number | null }>
  caveat: string
}

export const DEFAULT_REF_DENSITY_PER_KM2 = 2
export const SATURATION_CAVEAT = 'Estimate based on available OpenStreetMap data. OpenStreetMap is incomplete in places, so real competitor counts and saturation may differ.'

const valid = (p: { lat: number; lon: number }) => Number.isFinite(p.lat) && Number.isFinite(p.lon) && Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 180
const km = (a: LatLon, b: LatLon): number => distance(point([a.lon, a.lat]), point([b.lon, b.lat]), { units: 'kilometers' })
const round = (n: number, d = 2) => Math.round(n * 10 ** d) / 10 ** d

export function studyAreaKm2(center: LatLon, radiusKm: number): number {
  return area(circle([center.lon, center.lat], radiusKm, { steps: 64, units: 'kilometers' })) / 1_000_000
}

export function saturationScore(densityPerKm2: number, clarkEvans: number | null, refDensity = DEFAULT_REF_DENSITY_PER_KM2): SaturationScore {
  const d = Math.min(1, Math.max(0, densityPerKm2 / refDensity))
  // With fewer than two competitors there is no clustering information: the neutral value 0.5 (R = 1, random).
  const c = clarkEvans == null ? 0.5 : Math.min(1, Math.max(0, 1 - clarkEvans / 2))
  const score = round(100 * (0.6 * d + 0.4 * c), 1)
  const label = score < 25 ? 'low' : score < 50 ? 'moderate' : score < 75 ? 'high' : 'very high'
  return {
    score, label, densityComponent: round(d, 3), clusterComponent: round(c, 3), refDensityPerKm2: refDensity,
    formula: `Saturation = 100 x (0.6 x D + 0.4 x C); D = min(1, density / ${refDensity} per km2) = ${round(d, 3)}; C = clamp(1 - R / 2, 0, 1) = ${round(c, 3)}${clarkEvans == null ? ' (neutral: fewer than 2 competitors)' : ` with Clark-Evans R = ${round(clarkEvans, 2)}`}; result = ${score}`,
  }
}

export interface CompetitorStatsOptions {
  /** Radius of the study circle in km (the search radius). */
  radiusKm: number
  /** How far a competitor is assumed to serve, in km. Default 3. */
  serviceRadiusKm?: number
  refDensityPerKm2?: number
  /** Grid resolution for coverage sampling (cells per side). Default 40. */
  gridSize?: number
}

export function computeCompetitorStats(points: GeoPoint[], center: LatLon, opts: CompetitorStatsOptions): CompetitorStats {
  const radiusKm = Math.max(0.1, opts.radiusKm)
  const serviceRadiusKm = Math.max(0.1, opts.serviceRadiusKm ?? 3)
  const usable = points.filter(valid)
  const inside = usable.filter((p) => km(center, p) <= radiusKm)
  const areaKm2 = studyAreaKm2(center, radiusKm)
  const density = inside.length / areaKm2

  // Nearest neighbour among competitors inside the circle.
  const nn = inside.map((p) => {
    let best: number | null = null
    for (const q of inside) { if (q === p) continue; const d = km(p, q); if (best == null || d < best) best = d }
    return best
  })
  const nnVals = nn.filter((v): v is number => v != null)
  const meanNN = nnVals.length ? nnVals.reduce((a, b) => a + b, 0) / nnVals.length : null
  const expected = density > 0 ? 0.5 / Math.sqrt(density) : null
  const clarkEvans = meanNN != null && expected ? meanNN / expected : null

  // Coverage by grid sampling over the circle's bounding square (local flat approximation for the grid steps; distances via turf).
  const grid = Math.max(8, Math.min(80, opts.gridSize ?? 40))
  const latStep = (2 * radiusKm) / 111.32 / grid
  const lonStep = (2 * radiusKm) / (111.32 * Math.max(0.05, Math.cos((center.lat * Math.PI) / 180))) / grid
  let cells = 0; let covered = 0
  const gaps: OpportunityPocket[] = []
  for (let i = 0; i < grid; i++) {
    for (let j = 0; j < grid; j++) {
      const c: LatLon = { lat: center.lat - (grid / 2 - i - 0.5) * latStep, lon: center.lon - (grid / 2 - j - 0.5) * lonStep }
      if (km(center, c) > radiusKm) continue
      cells++
      let nearest = Infinity
      for (const p of inside) { const d = km(c, p); if (d < nearest) nearest = d }
      if (nearest <= serviceRadiusKm) covered++
      else gaps.push({ lat: round(c.lat, 5), lon: round(c.lon, 5), nearestCompetitorKm: round(nearest === Infinity ? radiusKm * 2 : nearest, 2) })
    }
  }
  // Pockets: the emptiest cells, kept apart (no two within one service radius) so they are distinct places.
  const pockets: OpportunityPocket[] = []
  for (const g of gaps.sort((a, b) => b.nearestCompetitorKm - a.nearestCompetitorKm)) {
    if (pockets.length >= 5) break
    if (pockets.every((p) => km(p, g) > serviceRadiusKm)) pockets.push(g)
  }
  const coverageShare = cells ? covered / cells : 0

  return {
    center, radiusKm, serviceRadiusKm, considered: usable.length, supplied: points.length, inRadius: inside.length,
    studyAreaKm2: round(areaKm2, 2), densityPerKm2: round(density, 3),
    meanNearestNeighbourKm: meanNN == null ? null : round(meanNN, 2),
    clarkEvansRatio: clarkEvans == null ? null : round(clarkEvans, 2),
    saturation: saturationScore(density, clarkEvans, opts.refDensityPerKm2),
    coverageShare: round(coverageShare, 3), uncoveredShare: round(1 - coverageShare, 3), pockets,
    perCompetitor: inside.map((p, i) => ({ id: p.id, name: p.name, distanceFromCenterKm: round(km(center, p), 2), nearestNeighbourKm: nn[i] == null ? null : round(nn[i] as number, 2) })),
    caveat: SATURATION_CAVEAT,
  }
}

/** Centre of a set of points (simple mean; fine at city scale), or null when none have coordinates. */
export function centroid(points: Array<{ lat: number; lon: number }>): LatLon | null {
  const u = points.filter(valid)
  if (!u.length) return null
  return { lat: u.reduce((a, p) => a + p.lat, 0) / u.length, lon: u.reduce((a, p) => a + p.lon, 0) / u.length }
}
