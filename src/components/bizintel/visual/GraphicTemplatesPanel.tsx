/** Marketing graphic templates bound to the brand kit: pick a template and size, fill the inputs, preview, export PNG. */
import React, { useEffect, useMemo, useRef, useState } from 'react'
import { NEUTRAL_BRAND, type BrandSlots } from '../../../lib/bizintel/visual/brandSlots'
import { drawLayout, layoutToPngBlob } from '../../../lib/bizintel/visual/canvasRender'
import { SIZES, TEMPLATES, buildTemplateLayout, exportStatus, validateTemplateInputs, type SizeId, type StatInput, type TemplateId } from '../../../lib/bizintel/visual/templates'
import { Notice, OutlineButton, download, input, labelStyle, surface } from './ui'

type Kind = 'text' | 'image' | 'list' | 'bool' | 'stats'
const FIELDS: Record<TemplateId, { key: string; label: string; kind: Kind }[]> = {
  'social-post': [{ key: 'headline', label: 'Headline', kind: 'text' }, { key: 'subhead', label: 'Supporting line', kind: 'text' }, { key: 'cta', label: 'Button text', kind: 'text' }, { key: 'imageUrl', label: 'Image', kind: 'image' }],
  'ad-creative': [{ key: 'headline', label: 'Headline', kind: 'text' }, { key: 'offer', label: 'Offer', kind: 'text' }, { key: 'cta', label: 'Button text', kind: 'text' }, { key: 'disclaimer', label: 'Small print', kind: 'text' }, { key: 'imageUrl', label: 'Image', kind: 'image' }],
  'product-promo': [{ key: 'productName', label: 'Product name', kind: 'text' }, { key: 'benefit', label: 'Main benefit', kind: 'text' }, { key: 'price', label: 'Price (as you set it)', kind: 'text' }, { key: 'cta', label: 'Button text', kind: 'text' }, { key: 'imageUrl', label: 'Product photo', kind: 'image' }],
  'service-promo': [{ key: 'serviceName', label: 'Service name', kind: 'text' }, { key: 'benefits', label: 'Benefits (one per line)', kind: 'list' }, { key: 'areaServed', label: 'Area served', kind: 'text' }, { key: 'cta', label: 'Button text', kind: 'text' }],
  testimonial: [{ key: 'quote', label: 'Customer quote', kind: 'text' }, { key: 'author', label: 'Customer name', kind: 'text' }, { key: 'permissionToQuote', label: 'I have permission to quote this', kind: 'bool' }],
  'before-after': [{ key: 'beforeUrl', label: 'Before image', kind: 'image' }, { key: 'afterUrl', label: 'After image', kind: 'image' }, { key: 'caption', label: 'Caption', kind: 'text' }],
  statistic: [{ key: 'title', label: 'Title', kind: 'text' }, { key: 'stats', label: 'Statistics', kind: 'stats' }],
  'website-mockup': [{ key: 'currentUrl', label: 'Current site screenshot', kind: 'image' }, { key: 'proposedUrl', label: 'Proposed design image', kind: 'image' }, { key: 'siteName', label: 'Site name', kind: 'text' }, { key: 'note', label: 'Note', kind: 'text' }],
  'sales-slide': [{ key: 'title', label: 'Slide title', kind: 'text' }, { key: 'bullets', label: 'Points (one per line)', kind: 'list' }, { key: 'footer', label: 'Footer', kind: 'text' }],
}

export function GraphicTemplatesPanel({ accent = '#22d3ee', brand = NEUTRAL_BRAND, loadKonva, initial }: { accent?: string; brand?: BrandSlots; /** Pass `() => import('konva')` where Konva is installed; otherwise Canvas 2D draws the preview. */ loadKonva?: () => Promise<any>; initial?: Partial<Record<TemplateId, Record<string, unknown>>> }) {
  const [id, setId] = useState<TemplateId>('social-post')
  const [size, setSize] = useState<SizeId>('square')
  const [values, setValues] = useState<Record<string, Record<string, unknown>>>(initial as any ?? {})
  const cur = values[id] ?? {}
  const meta = TEMPLATES.find((t) => t.id === id)!
  const set = (k: string, v: unknown) => setValues((s) => ({ ...s, [id]: { ...(s[id] ?? {}), [k]: v } }))
  const effectiveSize = meta.sizes.includes(size) ? size : meta.sizes[0]!
  const layout = useMemo(() => buildTemplateLayout(id, effectiveSize, brand, cur), [id, effectiveSize, brand, cur])
  const val = useMemo(() => validateTemplateInputs(id, cur, effectiveSize), [id, cur, effectiveSize])
  const status = exportStatus(layout)
  const host = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let dead = false
    const el = host.current
    if (!el) return
    el.innerHTML = ''
    const scale = Math.min(520 / layout.width, 520 / layout.height)
    ;(async () => {
      if (loadKonva) {
        const [Konva, { renderLayoutToKonva }] = await Promise.all([loadKonva().then((m) => m.default ?? m), import('../../../lib/bizintel/visual/konvaRender')])
        if (dead) return
        const box = document.createElement('div'); el.appendChild(box)
        await renderLayoutToKonva(Konva, layout, box as HTMLDivElement, { scale })
      } else {
        const c = document.createElement('canvas'); c.width = Math.round(layout.width * scale); c.height = Math.round(layout.height * scale)
        const g = c.getContext('2d')!; g.scale(scale, scale)
        await drawLayout(g, layout)
        if (!dead) el.appendChild(c)
      }
    })()
    return () => { dead = true }
  }, [layout, loadKonva])

  const upload = (k: string, f?: File | null) => { if (f) set(k, URL.createObjectURL(f)) }
  const stats = (cur.stats as StatInput[] | undefined) ?? []

  return (
    <div style={{ ...surface, display: 'grid', gridTemplateColumns: 'minmax(240px, 1fr) minmax(260px, 540px)', gap: 16 }}>
      <div>
        <strong>Marketing graphics</strong>
        <label style={labelStyle}>Template<select value={id} onChange={(e) => setId(e.target.value as TemplateId)} style={input}>{TEMPLATES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}</select></label>
        <label style={labelStyle}>Size<select value={effectiveSize} onChange={(e) => setSize(e.target.value as SizeId)} style={input}>{meta.sizes.map((s) => <option key={s} value={s}>{SIZES[s].label}</option>)}</select></label>
        {FIELDS[id].map((f) => (
          <label key={f.key} style={labelStyle}>{f.label}
            {f.kind === 'text' && <input style={input} value={(cur[f.key] as string) ?? ''} onChange={(e) => set(f.key, e.target.value)} />}
            {f.kind === 'list' && <textarea style={{ ...input, minHeight: 70 }} value={((cur[f.key] as string[]) ?? []).join('\n')} onChange={(e) => set(f.key, e.target.value.split('\n'))} />}
            {f.kind === 'bool' && <input type="checkbox" checked={cur[f.key] === true} onChange={(e) => set(f.key, e.target.checked)} style={{ marginLeft: 8 }} />}
            {f.kind === 'image' && <span style={{ display: 'block' }}><input type="file" accept="image/*" onChange={(e) => upload(f.key, e.target.files?.[0])} /><input style={{ ...input, marginTop: 4 }} placeholder="or paste an image URL" value={(cur[f.key] as string)?.startsWith('blob:') ? '' : ((cur[f.key] as string) ?? '')} onChange={(e) => set(f.key, e.target.value)} /></span>}
            {f.kind === 'stats' && (
              <span style={{ display: 'block' }}>
                {stats.map((s, i) => (
                  <span key={i} style={{ display: 'grid', gridTemplateColumns: '70px 1fr 90px', gap: 4, marginBottom: 4 }}>
                    <input style={input} placeholder="120" value={s.value} onChange={(e) => set('stats', stats.map((x, j) => (j === i ? { ...x, value: e.target.value } : x)))} />
                    <input style={input} placeholder="Jobs completed" value={s.label} onChange={(e) => set('stats', stats.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} />
                    <select style={input} value={s.kind} onChange={(e) => set('stats', stats.map((x, j) => (j === i ? { ...x, kind: e.target.value as 'fact' | 'estimate' } : x)))}><option value="fact">fact</option><option value="estimate">estimate</option></select>
                    {s.kind === 'fact' && <input style={{ ...input, gridColumn: '1 / 4' }} placeholder="Source (required for a fact)" value={s.source ?? ''} onChange={(e) => set('stats', stats.map((x, j) => (j === i ? { ...x, source: e.target.value } : x)))} />}
                  </span>
                ))}
                {stats.length < 4 && <OutlineButton accent={accent} onClick={() => set('stats', [...stats, { value: '', label: '', kind: 'estimate' }])}>Add statistic</OutlineButton>}
              </span>
            )}
          </label>
        ))}
      </div>
      <div>
        <div ref={host} />
        {val.errors.map((e) => <Notice key={e} tone="warn">{e}</Notice>)}
        {layout.blocked && <Notice tone="warn">{layout.blocked.message}</Notice>}
        {layout.disclosures.map((d) => <Notice key={d} tone="info">{d}</Notice>)}
        {!status.ok && !layout.blocked && <Notice tone="info">{status.reason}</Notice>}
        <div style={{ marginTop: 10 }}>
          <OutlineButton accent={accent} disabled={!status.ok} onClick={async () => download(await layoutToPngBlob(layout), `${id}-${effectiveSize}.png`)}>Export PNG ({layout.width} x {layout.height})</OutlineButton>
        </div>
      </div>
    </div>
  )
}
