import '../../src/style.css'
import React from 'react'
import { createRoot } from 'react-dom/client'
import { DemoPersonalizeProvider, useDemoPersonalize } from '@ohb/shared/personalization/DemoPersonalizeProvider'

// Mounts the REAL provider and modal. The page opens it with a source video the way the app does; every network call goes to the page's /api routes, which the driver answers.
const SOURCE = { id: 'demo-1', title: 'Local business promo', mediaType: 'video', originalPrompt: 'A friendly local business promotion', sourceMedia: '/src.mp4', poster: null, fullPrompt: 'A friendly local business promotion', shortPrompt: 'Local business promo', sourceType: 'go-ai-viral-video', model: 'kling-o1-video-edit', sourceMetadata: {} }
function Opener() {
  const ctx = useDemoPersonalize()
  ;(window as any).__ctx = ctx
  return <button data-testid="open-modal" onClick={() => ctx.openPersonalize({ source: SOURCE as any })}>Personalize</button>
}
createRoot(document.getElementById('root')!).render(<DemoPersonalizeProvider access="authenticated"><Opener /></DemoPersonalizeProvider>)
;(window as any).ready = true
