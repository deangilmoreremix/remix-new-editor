'use client'
/**
 * Service-area and competitor map: plain Leaflet (no react-leaflet), OpenStreetMap tiles with the required
 * attribution. Load it with React.lazy so Leaflet and its CSS stay out of the main bundle.
 * Competitors are circle markers (no default marker image files, which bundlers break).
 */
import { useEffect, useRef } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import type { LatLon } from '../../../lib/bizintel/discovery/competitorStats'
import type { MapMarker } from '../../../lib/bizintel/discovery/mapExport'

export const OSM_TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'
export const OSM_ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors'

export interface ServiceAreaMapProps {
  center: LatLon
  radiusKm: number
  serviceRadiusKm?: number
  competitors: MapMarker[]
  pockets?: LatLon[]
  height?: number
  accent?: string
  /** Override for tests or a self-hosted tile server. Defaults to the OpenStreetMap standard tiles. */
  tileUrl?: string
}

export default function ServiceAreaMap({ center, radiusKm, serviceRadiusKm, competitors, pockets = [], height = 320, accent = '#22d3ee', tileUrl = OSM_TILE_URL }: ServiceAreaMapProps) {
  const host = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = host.current
    if (!el) return
    const map = L.map(el, { scrollWheelZoom: false, attributionControl: true })
    L.tileLayer(tileUrl, { maxZoom: 19, attribution: OSM_ATTRIBUTION }).addTo(map)
    L.circle([center.lat, center.lon], { radius: radiusKm * 1000, color: accent, weight: 2, dashArray: '6 4', fillOpacity: 0.05 }).addTo(map)
    // Bounds from the centre and the diameter: a circle has no projected bounds until the map has a view.
    const bounds = L.latLng(center.lat, center.lon).toBounds(radiusKm * 2000)
    if (serviceRadiusKm) for (const c of competitors) L.circle([c.lat, c.lon], { radius: serviceRadiusKm * 1000, color: '#ef5b67', weight: 1, opacity: 0.35, fillOpacity: 0.06, interactive: false }).addTo(map)
    for (const c of competitors) L.circleMarker([c.lat, c.lon], { radius: 6, color: '#ffffff', weight: 1, fillColor: '#ef5b67', fillOpacity: 0.95, className: 'bizintel-competitor-marker' }).bindTooltip(c.name).addTo(map)
    for (const p of pockets) L.circleMarker([p.lat, p.lon], { radius: 9, color: '#28c98b', weight: 3, fillOpacity: 0, className: 'bizintel-gap-marker' }).bindTooltip('Possible gap (estimate)').addTo(map)
    L.circleMarker([center.lat, center.lon], { radius: 7, color: '#ffffff', weight: 2, fillColor: accent, fillOpacity: 1, className: 'bizintel-center-marker' }).bindTooltip('Search centre').addTo(map)
    map.fitBounds(bounds, { padding: [12, 12] })
    return () => { map.remove() }
  }, [center.lat, center.lon, radiusKm, serviceRadiusKm, competitors, pockets, accent, tileUrl])
  return <div ref={host} data-testid="bizintel-service-area-map" role="img" aria-label="Map of the search area and known competitors" style={{ height, width: '100%', borderRadius: 10, overflow: 'hidden', background: '#0b1015' }} />
}
