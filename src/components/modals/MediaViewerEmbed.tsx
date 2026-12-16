import React, { useEffect, useRef } from 'react'
import { EmbeddedMediaViewer } from './EmbeddedMediaViewer.jsx'

export interface EmbedChapter { startMs: number; title: string }
export interface EmbedTranscriptLine { startMs: number; endMs: number; text: string }
export interface EmbedTranscript { lang?: string; lines: EmbedTranscriptLine[]; translations?: Record<string, EmbedTranscriptLine[]> }
export interface EmbedFrame { blob: Blob; time: number; type: string }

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
  /** Project chapters (shows the Chapters tool and timeline ticks). Only pass real ones: nothing is invented. */
  chapters?: EmbedChapter[]
  /** A transcript for this clip (shows search, jump-to-line and copy). Stays on this device. */
  transcript?: EmbedTranscript
  /** A page that honours ?t= (enables "Copy link at this time"). Never pass a raw media file or a blob: URL. */
  shareUrl?: string
  /**
   * Enables "Use this frame" in Capture & Share. Throw an Error to show its message to the viewer (for example
   * "Sign in to save this frame"), or return a string to show as the success message. The handler can change between renders without restarting the viewer.
   */
  onUseFrame?: (frame: EmbedFrame) => void | string | Promise<void | string>
  /** A data-testid for the <video>/<audio> element, so a host's tests and analytics can keep finding it. */
  mediaTestId?: string
  /** Extra attributes for the media element (for example a data-template-id a host's tests read). */
  mediaAttrs?: Record<string, string>
  /** Called when the media fails to load, so the host can show its own fallback (poster, retry). */
  onMediaError?: () => void
  /** Called once the media has its metadata (or can play), so the host can clear a "still loading" hint. */
  onMediaReady?: () => void
  className?: string
  ariaLabel?: string
}

/**
 * The shared media viewer inside a React tree. The viewer owns its own DOM inside the host div, so it is created once
 * per source and torn down on unmount (React never re-renders its inside).
 */
export function MediaViewerEmbed({
  src, type = 'video', poster, autoplay = false, loop = false, compact = true, maxHeight = '50vh', mediaKey, mediaClass, remember = false, chapters, transcript, shareUrl, onUseFrame, mediaTestId, mediaAttrs, onMediaError, onMediaReady, className, ariaLabel = 'Video viewer',
}: MediaViewerEmbedProps): React.JSX.Element {
  const host = useRef<HTMLDivElement>(null)
  const viewerRef = useRef<EmbeddedMediaViewer | null>(null)
  const shareRef = useRef(shareUrl)
  shareRef.current = shareUrl
  // The handler is read through a ref, so a new function identity on every parent render never restarts playback.
  const useFrameRef = useRef(onUseFrame)
  useFrameRef.current = onUseFrame
  const hasUseFrame = !!onUseFrame
  const mediaErrorRef = useRef(onMediaError)
  mediaErrorRef.current = onMediaError
  const mediaReadyRef = useRef(onMediaReady)
  mediaReadyRef.current = onMediaReady
  const attrsKey = mediaAttrs ? JSON.stringify(mediaAttrs) : ''
  // Arrays are compared by content, not identity, for the same reason.
  const chaptersKey = chapters && chapters.length ? JSON.stringify(chapters) : ''
  const transcriptKey = transcript && transcript.lines?.length ? JSON.stringify(transcript) : ''
  useEffect(() => {
    const el = host.current
    if (!el || !src) return undefined
    const viewer = new EmbeddedMediaViewer({
      mediaUrl: src, mediaType: type, poster, autoplay, loop, compact, mediaKey, mediaClass, remember,
      ...(chaptersKey ? { chapters } : null),
      ...(transcriptKey ? { transcript } : null),
      ...(shareRef.current ? { shareUrl: shareRef.current } : null),
      ...(hasUseFrame ? { onUseFrame: (frame: EmbedFrame) => useFrameRef.current?.(frame) } : null),
    })
    viewer.mount(el)
    viewerRef.current = viewer
    const media = el.querySelector('video, audio')
    if (mediaTestId) media?.setAttribute('data-testid', mediaTestId)
    if (attrsKey) for (const [k, v] of Object.entries(JSON.parse(attrsKey) as Record<string, string>)) media?.setAttribute(k, v)
    const onError = () => mediaErrorRef.current?.()
    // Fires once per load: loadedmetadata and canplay both arrive during a normal load.
    let ready = false
    const onReady = () => { if (ready) return; ready = true; mediaReadyRef.current?.() }
    media?.addEventListener('error', onError)
    media?.addEventListener('loadedmetadata', onReady)
    media?.addEventListener('canplay', onReady)
    return () => { media?.removeEventListener('error', onError); media?.removeEventListener('loadedmetadata', onReady); media?.removeEventListener('canplay', onReady); viewerRef.current = null; viewer.unmount() }
    // chapters/transcript are tracked through their content keys on purpose
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src, type, poster, autoplay, loop, compact, mediaKey, mediaClass, remember, chaptersKey, transcriptKey, hasUseFrame, mediaTestId, attrsKey])
  // A link that arrives (or changes) after the viewer is open is applied in place, so playback is never restarted.
  useEffect(() => { viewerRef.current?.setShareUrl?.(shareUrl || null) }, [shareUrl])
  return <div ref={host} className={className} role="region" aria-label={ariaLabel} style={{ ['--pm-max-h' as string]: maxHeight }} />
}

export default MediaViewerEmbed
