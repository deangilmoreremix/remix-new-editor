import { OSM_ATTRIBUTION_TEXT, OSM_COPYRIGHT_URL } from '../../../../../netlify/functions/_personalization/src/server/businessDiscovery/osmPolicy'

/**
 * Attribution line for Lead Finder results. The businesses come from OpenStreetMap, whose licence (ODbL)
 * asks for this credit wherever the data is shown. Listings are community-edited map data and are never
 * presented as verified.
 */
export function OsmAttribution({ color = 'rgba(255,255,255,0.55)' }: { color?: string }) {
  return (
    <p data-testid="osm-attribution" style={{ margin: '10px 0 0', fontSize: 10, lineHeight: 1.4, color }}>
      <a href={OSM_COPYRIGHT_URL} target="_blank" rel="noopener noreferrer" style={{ color: 'inherit', textDecoration: 'underline' }}>
        {OSM_ATTRIBUTION_TEXT}
      </a>
      . Business details come from open map data and are not verified; check them before you reach out.
    </p>
  )
}
