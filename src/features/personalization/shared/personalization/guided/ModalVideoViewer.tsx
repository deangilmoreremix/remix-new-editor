import React, { useEffect, useRef } from 'react'
import { MediaViewerEmbed } from '../../../../../components/modals/MediaViewerEmbed'

export interface ModalVideoViewerProps {
  src: string
  poster?: string | null
  autoplay?: boolean
  loop?: boolean
  /** Cap on the picture's height. */
  maxHeight?: string
  ariaLabel: string
  /** Set on the viewer's own <video>, so hosts and tests still find the element they used to render. */
  videoTestId?: string
  /** Extra attributes for the viewer's own <video> (for example a data-* id the host relied on). */
  videoAttributes?: Record<string, string>
  /** The clip failed to load. */
  onError?: () => void
  /** The clip's metadata arrived (it is loading or playing). */
  onReady?: () => void
}

/**
 * The shared media viewer (Improve Picture, Info, Advanced, Captions, Zoom & View, speed, quality...) for a plain
 * video in the personalization modal. The Remotion live preview keeps its own player; every other video a person
 * watches in the modal uses this one.
 *
 * Clicks inside the viewer stay inside it, so a viewer placed in a selectable card never re-selects the card.
 */
export function ModalVideoViewer({
  src, poster, autoplay = true, loop = true, maxHeight = '50vh', ariaLabel, videoTestId, videoAttributes, onError, onReady,
}: ModalVideoViewerProps): React.JSX.Element {
  const host = useRef<HTMLDivElement>(null)
  // Read through refs, so a new handler identity on each render never re-attaches listeners.
  const onErrorRef = useRef(onError)
  onErrorRef.current = onError
  const onReadyRef = useRef(onReady)
  onReadyRef.current = onReady
  const attributesKey = JSON.stringify(videoAttributes ?? {})

  // MediaViewerEmbed (a child) mounts its viewer in its own effect, which runs before this one, so the <video> exists here.
  useEffect(() => {
    const video = host.current?.querySelector('video')
    if (!video) return undefined
    if (videoTestId) video.setAttribute('data-testid', videoTestId)
    for (const [name, value] of Object.entries(JSON.parse(attributesKey) as Record<string, string>)) video.setAttribute(name, value)
    const handleError = () => onErrorRef.current?.()
    const handleReady = () => onReadyRef.current?.()
    video.addEventListener('error', handleError)
    video.addEventListener('loadedmetadata', handleReady)
    video.addEventListener('canplay', handleReady)
    // MediaViewerEmbed mounts the <video> before this effect runs, so an early
    // error or metadata event may already have fired. Read the current state too.
    if (video.error) handleError()
    else if (video.readyState >= HTMLMediaElement.HAVE_METADATA) handleReady()
    return () => {
      video.removeEventListener('error', handleError)
      video.removeEventListener('loadedmetadata', handleReady)
      video.removeEventListener('canplay', handleReady)
    }
  }, [src, poster, autoplay, loop, videoTestId, attributesKey])

  return (
    <div
      ref={host}
      data-testid="pz-shared-viewer"
      onClick={(event) => event.stopPropagation()}
      style={{ width: '100%' }}
    >
      <MediaViewerEmbed
        src={src}
        type="video"
        poster={poster || undefined}
        autoplay={autoplay}
        loop={loop}
        maxHeight={maxHeight}
        className="w-full"
        ariaLabel={ariaLabel}
      />
    </div>
  )
}

export default ModalVideoViewer
