import React, { useEffect, useRef } from 'react'
import { EmbeddedMediaViewer } from './EmbeddedMediaViewer.jsx'

export interface MediaViewerEmbedProps {
  src: string
  type?: 'video' | 'audio' | 'image'
  poster?: string
  /** Starts muted (browsers only allow muted autoplay), like the plain <video autoPlay muted> it replaces. */
  autoplay?: boolean
  loop?: boolean
  /** Smaller chrome for narrow spaces: no file name or info row. Default true. */
  compact?: boolean
  /** Cap on the picture's height. Default 50vh. */
  maxHeight?: string
  /** A stable id for bookmarks / resume; defaults to a hash of the source's origin and path. */
  mediaKey?: string
  /** Extra class on the <video> so a host that already queries it by class keeps working. */
  mediaClass?: string
  /** Save resume point and bookmarks for this clip. Off by default: embedded clips are usually short previews or results. */
  remember?: boolean
  className?: string
  ariaLabel?: string
}

/**
 * The shared media viewer inside a React tree. The viewer owns its own DOM inside the host div, so it is created once
 * per source and torn down on unmount (React never re-renders its inside).
 */
export function MediaViewerEmbed({
  src, type = 'video', poster, autoplay = false, loop = false, compact = true, maxHeight = '50vh', mediaKey, mediaClass, remember = false, className, ariaLabel = 'Video viewer',
}: MediaViewerEmbedProps): React.JSX.Element {
  const host = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = host.current
    if (!el || !src) return undefined
    const viewer = new EmbeddedMediaViewer({ mediaUrl: src, mediaType: type, poster, autoplay, loop, compact, mediaKey, mediaClass, remember })
    viewer.mount(el)
    return () => viewer.unmount()
  }, [src, type, poster, autoplay, loop, compact, mediaKey, mediaClass, remember])
  return <div ref={host} className={className} role="region" aria-label={ariaLabel} style={{ ['--pm-max-h' as string]: maxHeight }} />
}

export default MediaViewerEmbed
