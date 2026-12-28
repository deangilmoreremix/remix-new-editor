/** Pick a logo and hero images; get brand colour roles with contrast-checked text colours. Feeds the brand kit slots. */
import React, { useState } from 'react'
import { extractBrandKitFromImages, type BrandKitExtraction } from '../../../lib/bizintel/visual/brandKitFromImages'
import { brandSlotsFrom, type BrandSlots } from '../../../lib/bizintel/visual/brandSlots'
import { toBrandKitColorFields } from '../../../lib/bizintel/visual/colorRoles'
import { Notice, OutlineButton, labelStyle, surface } from './ui'

export function BrandPalettePanel({ accent = '#22d3ee', businessName, fonts, onBrand }: { accent?: string; businessName?: string; fonts?: string[]; onBrand?: (b: BrandSlots, colorFields: ReturnType<typeof toBrandKitColorFields>) => void }) {
  const [logo, setLogo] = useState<File | null>(null)
  const [heroes, setHeroes] = useState<File[]>([])
  const [out, setOut] = useState<BrandKitExtraction | null>(null)
  const [busy, setBusy] = useState(false)
  const run = async () => {
    setBusy(true)
    try {
      const res = await extractBrandKitFromImages([...(logo ? [{ kind: 'logo' as const, source: logo }] : []), ...heroes.map((h) => ({ kind: 'hero' as const, source: h }))])
      setOut(res)
    } finally { setBusy(false) }
  }
  const roles = out?.roles
  return (
    <div style={surface}>
      <strong>Brand colours from images</strong>
      <div style={{ color: '#9ca3af' }}>Read from your logo and hero pictures. These are estimates from pixels: check them against your brand guide.</div>
      <label style={labelStyle}>Logo<input type="file" accept="image/*" onChange={(e) => setLogo(e.target.files?.[0] ?? null)} style={{ display: 'block' }} /></label>
      <label style={labelStyle}>Hero or product images<input type="file" accept="image/*" multiple onChange={(e) => setHeroes([...(e.target.files ?? [])])} style={{ display: 'block' }} /></label>
      <div style={{ marginTop: 10 }}><OutlineButton accent={accent} disabled={busy || (!logo && !heroes.length)} onClick={run}>{busy ? 'Reading...' : 'Extract colours'}</OutlineButton></div>
      {out && !roles && <Notice tone="warn">No usable colours found in those images.</Notice>}
      {out?.failed.length ? <Notice tone="warn">Could not read: {out.failed.join(', ')}</Notice> : null}
      {roles && (
        <div style={{ marginTop: 12 }}>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            {(['primary', 'secondary', 'accent', 'neutralLight', 'neutralDark'] as const).map((k) => (
              <div key={k} style={{ width: 120 }}>
                <div style={{ background: roles[k], height: 54, borderRadius: 8, border: '1px solid rgba(255,255,255,0.2)' }} />
                <div style={{ fontSize: 12 }}>{k} {roles[k]}</div>
                <div style={{ fontSize: 11, color: '#9ca3af' }}>{roles.sources[k]}</div>
              </div>
            ))}
          </div>
          <div style={{ marginTop: 8, fontSize: 12, color: '#9ca3af' }}>
            Text contrast: primary {roles.contrast.onPrimary}:1, secondary {roles.contrast.onSecondary}:1, accent {roles.contrast.onAccent}:1 (4.5:1 or more is good for body text).
          </div>
          {roles.warnings.map((w) => <Notice key={w} tone="warn">{w}</Notice>)}
          <div style={{ marginTop: 10 }}>
            <OutlineButton accent={accent} onClick={() => onBrand?.(brandSlotsFrom({ name: businessName, roles, fonts }), toBrandKitColorFields(roles))}>Use these in my brand kit</OutlineButton>
          </div>
        </div>
      )}
    </div>
  )
}
