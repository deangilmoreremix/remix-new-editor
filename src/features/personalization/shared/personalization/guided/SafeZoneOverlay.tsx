import { PLATFORM_ZONES } from '../intelligence/safeZones'
import { effectiveZone, useSafeZoneState } from '../intelligence/safeZoneStore'

/** Shades the part of the frame a platform's own buttons and captions cover. Sits over the preview stage; never changes the video. */
export function SafeZoneOverlay({ aspect }: { aspect: string }): React.JSX.Element | null {
  const s = useSafeZoneState()
  const base = PLATFORM_ZONES.find((z) => z.id === s.platformId && z.aspect === aspect)
  if (!base) return null
  const z = effectiveZone(base, s)
  const shade = 'rgba(239,68,68,.28)'
  const band = (style: React.CSSProperties) => <div aria-hidden style={{ position: 'absolute', background: shade, pointerEvents: 'none', ...style }} />
  return (
    <div data-testid="safe-zone-overlay" data-platform={z.id} aria-hidden style={{ position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 40 }}>
      {band({ left: 0, right: 0, top: 0, height: `${z.top * 100}%` })}
      {band({ left: 0, right: 0, bottom: 0, height: `${z.bottom * 100}%` })}
      {band({ left: 0, top: `${z.top * 100}%`, bottom: `${z.bottom * 100}%`, width: `${z.left * 100}%` })}
      {band({ right: 0, top: `${z.top * 100}%`, bottom: `${z.bottom * 100}%`, width: `${z.right * 100}%` })}
      <div style={{ position: 'absolute', left: 8, bottom: `calc(${z.bottom * 100}% + 4px)`, fontSize: 10, color: '#fff', background: 'rgba(0,0,0,.55)', padding: '1px 6px', borderRadius: 4 }}>
        {z.label} app area{z.adjusted ? ' (your margins)' : ' (estimate)'}
      </div>
    </div>
  )
}
