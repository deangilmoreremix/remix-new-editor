/**
 * slice final35 (harness only, not shipped): masonry variants for the canvas card kinds added in final35 (inset box-shadow, clip-path, several background
 * layers, blur / drop-shadow filter on the card itself, mix-blend-mode, a card-level border and shadow, a dashed border). Same construction as q33-designs:
 * the product's MasonryGallery + RveDesignStage registered as overlay designs, used as an on-screen layer at scale 0.8 through the real composition.
 * Card-level styles are applied with a <style> rule on the card elements (the product adapter never sets them), identical in preview and export.
 */
import React from 'react'
import { Img } from 'remotion'
import { MasonryGallery } from '../../../src/features/personalization/shared/personalization/templates/_upstream/rve-masonry-gallery/MasonryGallery'
import { RveDesignStage } from '../../../src/features/personalization/shared/personalization/templates/designs/rveSharedDesign'
import { brandGradients, brandPalette, canvasScale, fitLine, isPortrait, sceneBackground } from '../../../src/features/personalization/shared/personalization/templates/designs/batch3h/media'
import { slotText, type DesignAdapterProps } from '../../../src/features/personalization/shared/personalization/templates/designs/shared'
import { registerRemotionDesignTemplate } from '../../../src/features/personalization/shared/personalization/templates'
import type { RemotionDesignTemplate } from '../../../src/features/personalization/shared/personalization/templates/types'

const LAND = [{ col: 0, height: '45%', delay: 0 }, { col: 0, height: '50%', delay: 6 }, { col: 1, height: '55%', delay: 3 }, { col: 1, height: '40%', delay: 9 }, { col: 2, height: '40%', delay: 5 }, { col: 2, height: '55%', delay: 11 }]
const PORT = [{ col: 0, height: '30%', delay: 0 }, { col: 0, height: '36%', delay: 6 }, { col: 0, height: '28%', delay: 10 }, { col: 1, height: '36%', delay: 3 }, { col: 1, height: '26%', delay: 8 }, { col: 1, height: '32%', delay: 12 }]

/** Soft (photo-like) raster: gradient + smooth blobs, no hard checker (the final33 1:1 residual came from hard checker edges). */
function raster(w: number, h: number, hue: number, hard: boolean): string {
  const c = document.createElement('canvas'); c.width = w; c.height = h
  const x = c.getContext('2d')!
  const g = x.createLinearGradient(0, 0, w, h); g.addColorStop(0, `hsl(${hue},80%,45%)`); g.addColorStop(1, `hsl(${hue + 70},80%,60%)`)
  x.fillStyle = g; x.fillRect(0, 0, w, h)
  if (hard) {
    x.fillStyle = 'rgba(255,255,255,.35)'
    for (let i = 0; i < w; i += 40) for (let j = 0; j < h; j += 40) if (((i + j) / 40) % 2 === 0) x.fillRect(i, j, 40, 40)
    x.strokeStyle = '#fff'; x.lineWidth = 5; x.strokeRect(10, 10, w - 20, h - 20)
  } else {
    for (let n = 0; n < 7; n++) { const r = x.createRadialGradient(w * ((n * 37) % 100) / 100, h * ((n * 53) % 100) / 100, 0, w * ((n * 37) % 100) / 100, h * ((n * 53) % 100) / 100, w * 0.3); r.addColorStop(0, `hsla(${(hue + n * 40) % 360},90%,65%,.8)`); r.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = r; x.fillRect(0, 0, w, h) }
  }
  return c.toDataURL('image/png')
}
let pics: string[] | null = null
let soft: string[] | null = null
const picture = (i: number) => { if (!pics) pics = [0, 60, 120, 200, 260, 320].map((h) => raster(480, 360, h, true)); return pics[i % pics.length] }
const photo = (i: number) => { if (!soft) soft = [0, 60, 120, 200, 260, 320].map((h) => raster(480, 360, h, false)); return soft[i % soft.length] }

export type Variant35 = 'inset' | 'clip' | 'multibg' | 'cardfilter' | 'blend' | 'cardborder' | 'dashed' | 'all35' | 'urlsoft'

function content(variant: Variant35, i: number, label: string, fontPx: number, textColor: string, showLabel: boolean, k: number): { content: React.ReactNode; gradient?: string } {
  const abs: React.CSSProperties = { position: 'absolute' }
  const u = (n: number) => Math.round(n * k)
  const text = showLabel ? <div style={{ ...abs, left: '8%', right: '8%', bottom: '10%', fontSize: fontPx, fontWeight: 800, color: textColor, textShadow: `0 ${u(2)}px ${u(8)}px rgba(0,0,0,.6)`, lineHeight: 1.1 }}>{label}</div> : null
  const base = <Img src={picture(i)} style={{ ...abs, inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />
  if (variant === 'inset') return { content: <>{base}<div style={{ ...abs, left: '10%', top: '12%', width: '55%', height: '40%', borderRadius: u(12), background: `hsl(${i * 50},70%,45%)`, boxShadow: `inset 0 ${u(8)}px ${u(18)}px rgba(0,0,0,.7), inset 0 0 0 ${u(3)}px rgba(255,255,255,.55)` }} /><div style={{ ...abs, right: '8%', bottom: '8%', width: '38%', height: '30%', boxSizing: 'border-box', border: `${u(4)}px solid #fff`, borderRadius: u(14), boxShadow: `inset ${u(5)}px ${u(5)}px ${u(10)}px ${u(2)}px rgba(0,0,0,.6), ${u(3)}px ${u(6)}px ${u(12)}px rgba(0,0,0,.5)`, background: 'rgba(30,41,59,.85)' }} />{text}</> }
  if (variant === 'clip') return { content: <><div style={{ ...abs, inset: 0, background: 'linear-gradient(135deg,#0f172a,#334155)' }} /><Img src={picture(i)} style={{ ...abs, left: '6%', top: '8%', width: '48%', height: '40%', objectFit: 'cover', clipPath: 'polygon(50% 0%, 100% 100%, 0% 100%)' }} /><div style={{ ...abs, right: '8%', top: '10%', width: '32%', height: '24%', background: '#f59e0b', clipPath: 'circle(42% at 50% 50%)' }} /><div style={{ ...abs, left: '10%', bottom: '8%', width: '40%', height: '30%', background: `hsl(${i * 60},80%,55%)`, clipPath: `inset(10% round ${u(12)}px)` }} />{text}</> }
  if (variant === 'multibg') return { gradient: `linear-gradient(135deg, rgba(15,23,42,.55), rgba(15,23,42,0) 60%), url("${photo(i)}") center / cover no-repeat`, content: <><div style={{ ...abs, left: '10%', top: '10%', width: '50%', height: '40%', borderRadius: u(10), backgroundImage: `url("${picture(i + 2)}"), linear-gradient(90deg, #f59e0b, #ef4444)`, backgroundSize: `${u(60)}px ${u(45)}px, 100% 100%`, backgroundPosition: 'top left, 0 0', backgroundRepeat: 'no-repeat, no-repeat' }} />{text}</> }
  if (variant === 'blend') return { content: <>{base}<div style={{ ...abs, left: '8%', top: '10%', width: '50%', height: '40%', background: `linear-gradient(135deg,hsl(${i * 50},90%,55%),hsl(${i * 50 + 80},90%,50%))`, mixBlendMode: 'multiply', borderRadius: u(10) }} /><div style={{ ...abs, right: '6%', bottom: '10%', width: '44%', height: '34%', background: 'linear-gradient(90deg,#fde68a,#f472b6)', mixBlendMode: i % 2 ? 'screen' : 'overlay' }} />{text}</> }
  if (variant === 'dashed') return { content: <>{base}<div style={{ ...abs, left: '12%', top: '12%', width: '50%', height: '40%', boxSizing: 'border-box', border: `${u(3)}px dashed #fff`, borderRadius: u(8) }} />{text}</> }
  if (variant === 'urlsoft') return { gradient: `url("${photo(i)}") center / cover no-repeat`, content: <>{text}</> }
  if (variant === 'all35') return { gradient: `linear-gradient(160deg, rgba(0,0,0,.35), rgba(0,0,0,0) 50%), url("${photo(i + 1)}") center / cover no-repeat`, content: <><div style={{ ...abs, left: '10%', top: '10%', width: '46%', height: '38%', borderRadius: u(12), background: `hsl(${i * 60},80%,50%)`, boxShadow: `inset 0 ${u(6)}px ${u(14)}px rgba(0,0,0,.6)`, clipPath: 'inset(0% round 12px)' }} /><div style={{ ...abs, right: '8%', bottom: '8%', width: '38%', height: '32%', background: 'linear-gradient(90deg,#fde68a,#f472b6)', mixBlendMode: 'multiply' }} />{text}</> }
  return { content: <>{base}{text}</> }
}

function cardCss(variant: Variant35, k: number): string {
  const u = (n: number) => Math.round(n * k)
  const sel = `[data-q35="${variant}"] > div > div > div > div`
  if (variant === 'cardborder') return `${sel}{box-sizing:border-box;border:${u(5)}px solid rgba(255,255,255,.92);box-shadow:${u(4)}px ${u(10)}px ${u(22)}px ${u(2)}px rgba(0,0,0,.6), inset 0 0 ${u(14)}px rgba(0,0,0,.5);}`
  if (variant === 'cardfilter') return `${sel}{filter:drop-shadow(${u(4)}px ${u(8)}px ${u(10)}px rgba(0,0,0,.65));}${sel}:nth-child(2n){filter:blur(${u(1.5)}px) saturate(1.4);}`
  if (variant === 'all35') return `${sel}{clip-path:inset(0 round ${u(14)}px);}${sel}:nth-child(odd){filter:drop-shadow(${u(3)}px ${u(6)}px ${u(8)}px rgba(0,0,0,.6));}`
  return ''
}

function makeDesign(variant: Variant35): React.FC<DesignAdapterProps> {
  const C: React.FC<DesignAdapterProps> = (props) => {
    const k = canvasScale(props)
    const portrait = isPortrait(props)
    const layout = portrait ? PORT : LAND
    const columnCount = portrait ? 2 : 3
    const gap = Math.round(16 * k)
    const gradients = brandGradients(props)
    const { text: textColor } = brandPalette(props)
    const colWidth = (props.width * 0.9 - gap * (columnCount - 1)) / columnCount
    const labelPx = Math.round(40 * k)
    const label = fitLine(slotText(props, 'businessName', ['headline']), colWidth * 0.85, labelPx, 32)
    const labelIndex = portrait ? 0 : 2
    const blocks = layout.map((item, i) => {
      const c = content(variant, i, label, labelPx, textColor, i === labelIndex, k)
      return { ...item, gradient: c.gradient ?? gradients[i], content: c.content }
    })
    const css = cardCss(variant, k)
    return (
      <RveDesignStage designId={`q35-masonry-${variant}`} props={props}>
        <div data-q35={variant} style={{ width: '100%', height: '100%' }}>
          {css ? <style>{css}</style> : null}
          <MasonryGallery blocks={blocks} columnCount={columnCount} background={sceneBackground(props)} padding={`${Math.round(32 * k)}px`} gap={`${gap}px`} borderRadius={`${Math.round(14 * k)}px`} />
        </div>
      </RveDesignStage>
    )
  }
  return C
}

export function registerQ35Designs(): void {
  for (const v of ['inset', 'clip', 'multibg', 'cardfilter', 'blend', 'cardborder', 'dashed', 'all35', 'urlsoft'] as Variant35[]) {
    const t: RemotionDesignTemplate = {
      id: `q35-masonry-${v}`, name: `q35 masonry ${v}`, description: 'harness only', category: 'full-scene',
      source: { repository: 'harness', repositoryUrl: 'https://example.invalid', sourcePath: 'q35', license: 'MIT', attribution: 'harness' } as RemotionDesignTemplate['source'],
      component: makeDesign(v), textSlots: [{ key: 'businessName', field: 'businessName', label: 'Business name', primary: true }],
      colors: [{ role: 'primary', label: 'p' }, { role: 'accent', label: 'a' }, { role: 'text', label: 't' }],
      media: [], animation: { durationInFrames: 60, delayInFrames: 0, easing: 'spring' },
      placement: { x: 0.5, y: 0.5, scale: 1, opacity: 1, animation: 'none' },
      capabilities: { preview: true, browserExport: true }, previewCompatible: true,
    }
    registerRemotionDesignTemplate(t)
  }
}
