import { useEffect, useMemo } from 'react'
import { compareVideoRoles, type VideoChange, type VideoRole, type VideoRoleId } from '../roleSuggestions'
import { C, hintStyle } from './tokens'

// What the last mounted copy saw, so a video chosen in "Your video" (or Advanced's Source video) is compared when the next step mounts.
let lastSeen: { url: string; roles: VideoRole[] } | null = null
/** Test hook. */
export function resetVideoChangeMemory(): void { lastSeen = null }

/**
 * Tells the person, after they pick a different source video, which of their choices still apply and which this video cannot show.
 * Reports only: their logo, photos and details are untouched. Renders nothing when the video did not change or nothing differs.
 */
export function VideoChangeNotice({ videoUrl, roles, held }: { videoUrl: string | undefined; roles: readonly VideoRole[]; held: ReadonlySet<VideoRoleId> }): React.JSX.Element | null {
  const change: VideoChange | null = useMemo(() => {
    if (!videoUrl || !lastSeen || lastSeen.url === videoUrl) return null
    const c = compareVideoRoles(lastSeen.roles, roles, held)
    return c.notSupported.length === 0 && c.newlyAvailable.length === 0 ? null : c
  }, [videoUrl, roles, held])
  useEffect(() => { if (videoUrl) lastSeen = { url: videoUrl, roles: [...roles] } }, [videoUrl, roles])
  if (!change) return null
  return (
    <div role="status" data-testid="video-change-notice" style={{ border: `1px solid ${C.border}`, borderRadius: 8, padding: 8, display: 'flex', flexDirection: 'column', gap: 4 }}>
      <div style={{ fontSize: 11, color: C.text, fontWeight: 600 }}>You changed the video. Your choices are kept.</div>
      {change.notSupported.length > 0 && <div data-testid="video-change-unsupported" style={{ fontSize: 11, color: '#fcd34d' }}>This video has no place for: {change.notSupported.map((r) => r.label).join(', ')}. What you chose is still saved, but it will not appear in this video.</div>}
      {change.newlyAvailable.length > 0 && <div data-testid="video-change-new" style={hintStyle}>New in this video: {change.newlyAvailable.map((r) => r.label).join(', ')}. See the suggestions below.</div>}
    </div>
  )
}
