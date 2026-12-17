/**
 * Preview side of the library-animation verification (libverify.mjs): mounts the PRODUCTION LibraryAnimationsLayer (the sandboxed
 * code-preview.html frame the Personalization player uses) over a still background, seeks it to a frame, and lists the library ids.
 * window.__setBg(dataUrl), window.__show(animations, frame), window.__ids() -> { mg:[{id,usable,why}], hf, rui, tpl }.
 */
import React from 'react'
import { createRoot } from 'react-dom/client'
import { LibraryAnimationsLayer } from '../../../src/features/personalization/shared/personalization/preview/LibraryAnimationsLayer'
import { loadMgTemplates } from '../../../src/cinegen/lib/occ/mg-templates'
import { hyperframesItems } from '../../../src/cinegen/lib/hyperframes/overlay'

const w = window as unknown as Record<string, unknown>
let setState: (s: { animations: unknown[]; frame: number }) => void = () => {}
const App: React.FC = () => {
  const [s, set] = React.useState<{ animations: unknown[]; frame: number }>({ animations: [], frame: 0 })
  setState = set
  return <div style={{ position: 'absolute', inset: 0 }}><LibraryAnimationsLayer animations={s.animations as never} width={1920} height={1080} fps={30} frame={s.frame} durationInFrames={90} /></div>
}
createRoot(document.getElementById('stage')!.appendChild(document.createElement('div'))).render(<App />)
w.__setBg = (url: string) => { (document.getElementById('bg') as HTMLImageElement).src = url }
w.__show = (animations: unknown[], frame: number) => setState({ animations, frame })
w.__ids = async () => {
  const mg = await loadMgTemplates()
  const items = hyperframesItems()
  return {
    mg: mg.map((t) => ({ id: `mg:${t.id}`, usable: t.usable, why: t.why ?? null, name: t.name, category: t.category, seconds: t.durationInFrames / t.fps })),
    hf: items.filter((i) => i.type !== 'remotionui' && !i.id.startsWith('rui:') && !i.id.startsWith('tpl:')).map((i) => i.id),
    rui: items.filter((i) => i.id.startsWith('rui:')).map((i) => i.id),
    tpl: items.filter((i) => i.id.startsWith('tpl:')).map((i) => i.id),
  }
}
w.__ready = true
