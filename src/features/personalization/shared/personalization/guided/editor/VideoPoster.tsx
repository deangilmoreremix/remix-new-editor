'use client'

import { useEffect, useRef, useState } from 'react'

/**
 * A real frame of a picture-in-picture clip, for the still stage (the live Player draws the moving clip itself). A paused, muted
 * `<video>` is seeked to `time` and left on that frame; if the clip cannot be loaded (blocked address, no CORS needed for display,
 * unsupported file) the caller's label is shown instead, so a bad link never leaves an empty box.
 */
export function VideoPoster({ src, time, radius, opacity, fallback }: { src: string; time: number; radius: number; opacity: number; fallback: string }): React.JSX.Element {
  const ref = useRef<HTMLVideoElement | null>(null)
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading')
  useEffect(() => { setState('loading') }, [src])
  useEffect(() => {
    const v = ref.current
    if (!v || state !== 'ready') return
    const t = Math.max(0, time)
    if (Math.abs(v.currentTime - t) > 0.02) { try { v.currentTime = t } catch { /* not seekable yet */ } }
  }, [time, state])
  return (
    <>
      <video
        ref={ref}
        data-testid="video-poster"
        data-poster-state={state}
        src={src}
        muted
        playsInline
        preload="auto"
        aria-hidden
        onLoadedData={() => setState('ready')}
        onError={() => setState('error')}
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', borderRadius: `${Math.round(radius * 100)}%`, opacity: state === 'ready' ? opacity : 0, pointerEvents: 'none' }}
      />
      {state !== 'ready' && <span aria-hidden style={{ position: 'relative', maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{fallback}</span>}
    </>
  )
}
