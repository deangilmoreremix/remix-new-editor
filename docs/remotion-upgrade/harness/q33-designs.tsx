/**
 * slice final33 (harness only, not shipped): masonry variants that put each card type the canvas path now paints (border, box-shadow, url() background,
 * CSS filter) into the product's own MasonryGallery + RveDesignStage, registered as overlay designs so they go through the real composition, the real
 * Player and the real export. Used with the layer-scale option of __cmpInfo / __cmpMount / __cmpCapture (the editor's size control).
 */
import React from 'react'
import { Img } from 'remotion'
import { MasonryGallery } from '../../../src/features/personalization/shared/personalization/templates/_upstream/rve-masonry-gallery/MasonryGallery'
import { RveDesignStage } from '../../../src/features/personalization/shared/personalization/templates/designs/rveSharedDesign'
import { BrandMediaFill, brandGradients, brandPalette, canvasScale, fitLine, isPortrait, sceneBackground } from '../../../src/features/personalization/shared/personalization/templates/designs/batch3h/media'
import { slotText, type DesignAdapterProps } from '../../../src/features/personalization/shared/personalization/templates/designs/shared'
import { registerRemotionDesignTemplate } from '../../../src/features/personalization/shared/personalization/templates'
import type { RemotionDesignTemplate } from '../../../src/features/personalization/shared/personalization/templates/types'

const LAND = [{ col: 0, height: '45%', delay: 0 }, { col: 0, height: '50%', delay: 6 }, { col: 1, height: '55%', delay: 3 }, { col: 1, height: '40%', delay: 9 }, { col: 2, height: '40%', delay: 5 }, { col: 2, height: '55%', delay: 11 }]
const PORT = [{ col: 0, height: '30%', delay: 0 }, { col: 0, height: '36%', delay: 6 }, { col: 0, height: '28%', delay: 10 }, { col: 1, height: '36%', delay: 3 }, { col: 1, height: '26%', delay: 8 }, { col: 1, height: '32%', delay: 12 }]

/** A detailed raster (checks + diagonal ramp), so a sampling or placement error shows. */
function raster(w: number, h: number, hue: number): string {
  const c = document.createElement('canvas'); c.width = w; c.height = h
  const x = c.getContext('2d')!
  const g = x.createLinearGradient(0, 0, w, h); g.addColorStop(0, `hsl(${hue},80%,45%)`); g.addColorStop(1, `hsl(${hue + 70},80%,60%)`)
  x.fillStyle = g; x.fillRect(0, 0, w, h)
  x.fillStyle = 'rgba(255,255,255,.35)'
  for (let i = 0; i < w; i += 40) for (let j = 0; j < h; j += 40) if (((i + j) / 40) % 2 === 0) x.fillRect(i, j, 40, 40)
  x.strokeStyle = '#fff'; x.lineWidth = 5; x.strokeRect(10, 10, w - 20, h - 20)
  return c.toDataURL('image/png')
}
let pics: string[] | null = null
const picture = (i: number) => { const photo = (globalThis as { __photoUrl?: string }).__photoUrl; if (photo) return photo; if (!pics) pics = [0, 60, 120, 200, 260, 320].map((h) => raster(480, 360, h)); return pics[i % pics.length] }

export type Variant = 'border' | 'shadow' | 'urlbg' | 'filter' | 'all' | 'plain' | 'dash' | 'clip' | 'tile' | 'blend' | 'cardbs' | 'cardclip' | 'cardblend' | 'dots'

function content(variant: Variant, i: number, label: string, fontPx: number, textColor: string, showLabel: boolean, k: number): { content: React.ReactNode; gradient?: string; cardStyle?: React.CSSProperties } {
  const abs: React.CSSProperties = { position: 'absolute' }
  const u = (n: number) => Math.round(n * k)
  const text = showLabel ? <div style={{ ...abs, left: '8%', right: '8%', bottom: '10%', fontSize: fontPx, fontWeight: 800, color: textColor, textShadow: `0 ${u(2)}px ${u(8)}px rgba(0,0,0,.6)`, lineHeight: 1.1 }}>{label}</div> : null
  if (variant === 'border') return { content: <><Img src={picture(i)} style={{ ...abs, inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} /><div style={{ ...abs, inset: 0, boxSizing: 'border-box', border: `${u(6)}px solid rgba(255,255,255,.9)`, borderRadius: u(14) }} /><div style={{ ...abs, left: '18%', top: '18%', width: '40%', height: '30%', boxSizing: 'border-box', border: `${u(3)}px solid #fbbf24`, borderLeftWidth: u(8), borderRadius: u(10), background: 'rgba(0,0,0,.25)' }} />{text}</> }
  // slice final38: dashed / dotted borders (rounded, square, thin, wide) over a picture
  // slice masonry2: dotted borders of 1-5 px (rounded; the sixth box is a square 5 px one) on child boxes over the picture
  if (variant === 'dots') return { content: <><Img src={picture(i)} style={{ ...abs, inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />{[1, 2, 3, 4, 5, 5].map((bw, j) => <div key={j} style={{ ...abs, left: `${6 + (j % 3) * 30}%`, top: `${8 + Math.floor(j / 3) * 30}%`, width: '26%', height: '22%', boxSizing: 'border-box', border: `${u(bw)}px dotted ${j % 2 ? '#fbbf24' : '#ffffff'}`, borderRadius: j === 5 ? 0 : u(10 + bw) }} />)}{text}</> }
  if (variant === 'dash') return { content: <><Img src={picture(i)} style={{ ...abs, inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} /><div style={{ ...abs, inset: '6%', boxSizing: 'border-box', border: `${u(3)}px dashed rgba(255,255,255,.95)`, borderRadius: u(14) }} /><div style={{ ...abs, left: '16%', top: '16%', width: '44%', height: '28%', boxSizing: 'border-box', border: `${u(4)}px dotted #fbbf24`, borderRadius: u(12), background: 'rgba(0,0,0,.25)' }} /><div style={{ ...abs, right: '14%', top: '14%', width: '22%', height: '22%', boxSizing: 'border-box', border: `${u(2)}px dashed #34d399` }} />{text}</> }
  // slice final38: clip-path shapes (polygon, circle, inset, path()), tiled / layered gradients, child mix-blend-mode, card-level border + shadow, card-level clip-path + shadow
  if (variant === 'clip') return { content: <><Img src={picture(i)} style={{ ...abs, inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} /><div style={{ ...abs, left: '8%', top: '10%', width: '38%', height: '34%', background: `hsl(${i * 50},85%,55%)`, clipPath: 'polygon(50% 0%, 100% 100%, 0% 100%)' }} /><div style={{ ...abs, left: '52%', top: '10%', width: '36%', height: '30%', background: '#fbbf24', clipPath: 'circle(50% at 50% 50%)' }} /><div style={{ ...abs, left: '10%', top: '52%', width: '40%', height: '28%', background: '#34d399', clipPath: 'inset(8% 12% round 14px)' }} /><div style={{ ...abs, left: '54%', top: '48%', width: '34%', height: '30%', background: '#f472b6', clipPath: 'path("M 0 0 L 80 0 Q 100 40 60 90 L 0 70 Z")' }} />{text}</> }
  if (variant === 'tile') return { content: <><Img src={picture(i)} style={{ ...abs, inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} /><div style={{ ...abs, left: '8%', top: '10%', width: '44%', height: '36%', borderRadius: u(10), backgroundImage: 'linear-gradient(45deg, rgba(255,255,255,.45) 25%, transparent 25%, transparent 50%, rgba(255,255,255,.45) 50%, rgba(255,255,255,.45) 75%, transparent 75%)', backgroundSize: `${u(24)}px ${u(24)}px`, backgroundColor: 'rgba(0,0,0,.35)' }} /><div style={{ ...abs, left: '56%', top: '14%', width: '34%', height: '40%', backgroundImage: 'linear-gradient(rgba(255,255,255,.7) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,.7) 1px, transparent 1px)', backgroundSize: `${u(20)}px ${u(20)}px, ${u(20)}px ${u(20)}px`, backgroundColor: 'rgba(0,40,90,.45)' }} /><div style={{ ...abs, left: '8%', top: '54%', width: '50%', height: '26%', backgroundImage: 'linear-gradient(90deg, #f59e0b, #ef4444)', backgroundSize: '50% 100%', backgroundRepeat: 'repeat-x', backgroundPosition: '10px 0' }} />{text}</> }
  if (variant === 'blend') return { content: <><Img src={picture(i)} style={{ ...abs, inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} /><div style={{ ...abs, left: '8%', top: '10%', width: '40%', height: '36%', background: `hsl(${i * 50},90%,55%)`, mixBlendMode: 'multiply', borderRadius: u(10) }} /><div style={{ ...abs, left: '52%', top: '14%', width: '38%', height: '34%', background: '#38bdf8', mixBlendMode: 'screen' }} /><div style={{ ...abs, left: '12%', top: '54%', width: '44%', height: '26%', background: '#f59e0b', mixBlendMode: 'difference', borderRadius: u(14) }} />{text}</> }
  if (variant === 'cardbs') return { cardStyle: { boxSizing: 'border-box', border: `${u(4)}px solid #fbbf24`, boxShadow: `${u(4)}px ${u(10)}px ${u(24)}px ${u(2)}px rgba(0,0,0,.7)` }, content: <><Img src={picture(i)} style={{ ...abs, inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />{text}</> }
  if (variant === 'cardblend') return { cardStyle: { mixBlendMode: i % 2 ? 'multiply' : 'screen', boxShadow: `${u(4)}px ${u(10)}px ${u(24)}px ${u(2)}px rgba(0,0,0,.5)` }, content: <><Img src={picture(i)} style={{ ...abs, inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />{text}</> }
  if (variant === 'cardclip') return { cardStyle: { clipPath: 'inset(-40px -40px -40px -40px round 14px)', boxShadow: `${u(4)}px ${u(10)}px ${u(24)}px ${u(2)}px rgba(0,0,0,.7)` }, content: <><Img src={picture(i)} style={{ ...abs, inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />{text}</> }
  if (variant === 'shadow') return { content: <><div style={{ ...abs, inset: 0, background: 'linear-gradient(135deg,#1e293b,#334155)' }} /><div style={{ ...abs, left: '14%', top: '14%', width: '50%', height: '44%', borderRadius: u(12), background: `linear-gradient(135deg,hsl(${i * 50},85%,55%),hsl(${i * 50 + 60},85%,45%))`, boxShadow: `${u(4)}px ${u(10)}px ${u(22)}px ${u(2)}px rgba(0,0,0,.65), 0 0 ${u(10)}px rgba(255,255,255,.35)` }} />{text}</> }
  if (variant === 'urlbg') return { gradient: `url("${picture(i)}") center / cover no-repeat`, content: <><div style={{ ...abs, left: '12%', top: '12%', width: '46%', height: '40%', backgroundImage: `url("${picture(i + 2)}")`, backgroundSize: 'contain', backgroundPosition: '20% 80%', backgroundRepeat: 'no-repeat', backgroundColor: 'rgba(255,255,255,.15)', borderRadius: u(10) }} />{text}</> }
  if (variant === 'filter') return { content: <><Img src={picture(i)} style={{ ...abs, inset: 0, width: '100%', height: '100%', objectFit: 'cover', filter: i % 3 === 0 ? 'grayscale(1) contrast(1.25)' : i % 3 === 1 ? 'brightness(0.8) saturate(1.5) hue-rotate(25deg)' : 'blur(3px) sepia(0.6)' }} /><div style={{ ...abs, left: '14%', top: '14%', width: '34%', height: '26%', background: '#f59e0b', borderRadius: u(10), filter: `drop-shadow(${u(3)}px ${u(6)}px ${u(8)}px rgba(0,0,0,.7))` }} />{text}</> }
  if (variant === 'all') return { gradient: `url("${picture(i + 1)}") center / cover no-repeat`, content: <><div style={{ ...abs, left: '10%', top: '10%', width: '46%', height: '40%', borderRadius: u(12), boxSizing: 'border-box', border: `${u(4)}px solid #fff`, background: `hsl(${i * 60},80%,50%)`, boxShadow: `${u(3)}px ${u(8)}px ${u(18)}px rgba(0,0,0,.6)`, filter: 'saturate(1.3)' }} /><Img src={picture(i + 3)} style={{ ...abs, right: '8%', bottom: '8%', width: '40%', height: '34%', objectFit: 'cover', filter: 'grayscale(.8)' }} />{text}</> }
  return { content: <Img src={picture(i)} style={{ ...abs, inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} /> }
}

function makeDesign(variant: Variant): React.FC<DesignAdapterProps> {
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
      const c = variant === 'plain' ? { content: <BrandMediaFill image={null} label={label} background={gradients[i]} fontSizePx={labelPx} textColor={textColor} showLabel={i === labelIndex} />, gradient: undefined } : content(variant, i, label, labelPx, textColor, i === labelIndex, k)
      return { ...item, gradient: c.gradient ?? gradients[i], content: c.content, cardStyle: (c as { cardStyle?: React.CSSProperties }).cardStyle }
    })
    return (
      <RveDesignStage designId={`q33-masonry-${variant}`} props={props}>
        <MasonryGallery blocks={blocks} columnCount={columnCount} background={sceneBackground(props)} padding={`${Math.round(32 * k)}px`} gap={`${gap}px`} borderRadius={`${Math.round(14 * k)}px`} />
      </RveDesignStage>
    )
  }
  return C
}

export function registerQ33Designs(): void {
  for (const v of ['plain', 'border', 'shadow', 'urlbg', 'filter', 'all', 'dash', 'clip', 'tile', 'blend', 'cardbs', 'cardclip', 'cardblend', 'dots'] as Variant[]) {
    const t: RemotionDesignTemplate = {
      id: `q33-masonry-${v}`, name: `q33 masonry ${v}`, description: 'harness only', category: 'full-scene',
      source: { repository: 'harness', repositoryUrl: 'https://example.invalid', sourcePath: 'q33', license: 'MIT', attribution: 'harness' } as RemotionDesignTemplate['source'],
      component: makeDesign(v), textSlots: [{ key: 'businessName', field: 'businessName', label: 'Business name', primary: true }],
      colors: [{ role: 'primary', label: 'p' }, { role: 'accent', label: 'a' }, { role: 'text', label: 't' }],
      media: [], animation: { durationInFrames: 60, delayInFrames: 0, easing: 'spring' },
      placement: { x: 0.5, y: 0.5, scale: 1, opacity: 1, animation: 'none' },
      capabilities: { preview: true, browserExport: true }, previewCompatible: true,
    }
    registerRemotionDesignTemplate(t)
  }
}
