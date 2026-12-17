// Built by scripts/check-product-export.mts. Carries a saved worker response through the app's own plan -> apply -> preview-input -> export path for one chosen product or service.
import React from 'react'
import { createRoot } from 'react-dom/client'
import { Player, type PlayerRef } from '@remotion/player'
import { exportPersonalizedVideo } from '@ohb/shared/personalization/webExport'
import { PersonalizationComposition } from '@ohb/shared/personalization/preview/PersonalizationComposition'
import { createDefaultPreviewSettings, createLayoutLayers, totalDurationInFrames } from '@ohb/shared/personalization/preview/presets'
import { buildPlan } from '@ohb/shared/personalization/personalizationPlan'
import { deriveVideoRoles } from '@ohb/shared/personalization/roleSuggestions'
import { applyPlanItems } from '@ohb/shared/personalization/planApply'
import { buildPreviewInput } from '@ohb/shared/personalization/guided/buildPreviewInput'
import { recommendVideo } from '@ohb/shared/personalization/discoveredVideos'
import { discoveredVariables } from '@ohb/shared/personalization/profileSuggestions'
import { newClip, normalizeClips } from '@ohb/shared/personalization/preview/clipLayers'
import { sanitizeProfile } from '@ohb/shared/personalization/savedProfile'

;(window as any).runProduct = async (opts: { found: { assets: any[]; profile: any }; pick: { kind: 'product' | 'service'; name: string }; noBrandFont?: boolean; clips?: Array<{ mediaUrl: string; mode: 'pip' | 'window' | 'broll'; corner?: string; sizePct?: number; startSec: number; durationSec: number; volume?: number }>; previewFrame?: number }) => {
  const { pick } = opts
  // The saved-profile cleaning the modal applies, run here because this page is bundled with the app's own path aliases.
  const found = { assets: opts.found.assets, profile: sanitizeProfile(opts.found.profile) as any }
  const sel = pick.kind === 'product' ? { products: [pick.name], services: [] as string[] } : { products: [] as string[], services: [pick.name] }
  // The video the person chose decides which layers exist: a product showcase has a product photo and an offer line, a service promotion a service photo and a supporting line.
  const layout = pick.kind === 'product' ? 'product-showcase' : 'service-promotion'
  const base = createDefaultPreviewSettings({ layout, layers: createLayoutLayers(layout, '16:9'), durationInFrames: 90, showEndCard: false })
  const st = {
    form: { businessName: found.profile.name, website: found.profile.website, phone: found.profile.phone?.value } as Record<string, string | undefined>,
    layers: base.layers.map((l) => ({ ...l })) as any[],
    imported: [] as Array<{ assetId: string; section: string }>,
    colors: { ...base.brandColors } as { primary?: string; accent?: string },
    fonts: undefined as any,
    endCard: false,
  }
  const count = (k: string) => base.layers.filter((l: any) => l.kind === k && l.visible !== false).length
  const roles = deriveVideoRoles({ layers: base.layers, showEndCard: false, hasVoiceover: false })
  const b = found.profile.brand
  const plan = buildPlan({
    assets: found.assets, profile: found.profile, client: st.form as any, roles, slots: { product: count('productImage'), service: count('serviceImage') }, layerKinds: base.layers.filter((l: any) => l.visible !== false).map((l: any) => l.kind), placed: {}, showEndCard: false,
    discoveredColors: { primary: b?.primary_color ?? undefined, accent: b?.accent_color ?? undefined }, selection: sel, brandFonts: null, now: new Date('2026-12-13'),
  })
  const items = plan.filter((i) => i.selectedByDefault && i.status === 'ready')
  const applied = await applyPlanItems(items, {
    client: st.form as any,
    updateClientForm: (p) => { Object.assign(st.form, p) },
    getLayerText: (k) => st.layers.find((l) => l.kind === k)?.text,
    setLayerText: (k, t) => { st.layers = st.layers.map((l) => (l.kind === k ? { ...l, text: t } : l)) },
    importAsset: async (assetId, section) => { st.imported.push({ assetId, section }); return ['lib-' + assetId] },
    removeLibraryAsset: () => {},
    brandColors: st.colors, setBrandColors: (p) => { Object.assign(st.colors, p) },
    showEndCard: false, setShowEndCard: (on) => { st.endCard = on },
    brandFonts: st.fonts, setBrandFonts: (n) => { st.fonts = n },
  })
  // What the modal's asset library holds after the photos were imported: the logo slot and the product slots, in the order they were imported.
  const lib: any = { products: [] as any[] }
  for (const imp of st.imported) {
    const a = found.assets.find((x) => x.id === imp.assetId)
    if (!a) continue
    const asset = { id: 'lib-' + a.id, role: imp.section === 'logo' ? 'logo' : 'product', name: a.id, url: a.sourceUrl, isPrimary: true, width: a.width, height: a.height, createdAt: '2026-12-13', sourceCategory: a.category }
    if (imp.section === 'logo') lib.primaryLogo = asset
    else if (imp.section === 'products' || imp.section === 'services') lib.products.push(asset)
  }
  const rec = recommendVideo(found.profile, pick.name)
  const videoUrl = rec.video?.url ?? new URL('/src.mp4', location.href).href
  // Footage placed inside the video: each clip is fetched, held as a blob the way the modal holds a brought-in file, and handed to the settings through the app's own helpers.
  const placed = []
  for (const [i, c] of (opts.clips ?? []).entries()) {
    const blob = await (await fetch(c.mediaUrl)).blob()
    const clip = newClip({ id: 'clip' + i, mediaUrl: c.mediaUrl, url: URL.createObjectURL(blob), title: 'Clip ' + i, mode: c.mode, aspect: 16 / 9 })
    placed.push({ ...clip, startSec: c.startSec, durationSec: c.durationSec, ...(c.corner ? { corner: c.corner as never } : {}), ...(c.sizePct ? { sizePct: c.sizePct } : {}), ...(c.volume !== undefined ? { volume: c.volume } : {}) })
  }
  const settings = { ...base, clips: placed.length ? normalizeClips(placed) : undefined, layers: st.layers, brandColors: { ...base.brandColors, ...st.colors }, showEndCard: st.endCard, brandFonts: opts.noBrandFont ? undefined : st.fonts }
  const built = buildPreviewInput({ source: null, previewSettings: settings as any, previewVideo: { url: videoUrl, poster: null, title: rec.video?.title ?? 'Source video', kind: 'uploaded' } as any, clientForm: st.form as any, assets: lib })
  // Preview mode: draw the very same input in the browser preview (the Remotion Player the modal uses), paused on one frame, instead of exporting it.
  if (typeof opts.previewFrame === 'number') {
    const sset = built.settings as any
    const W = sset.width, H = sset.height, fps = sset.fps || 30, dur = Math.max(1, totalDurationInFrames(sset))
    document.body.style.margin = '0'
    const host = document.createElement('div'); host.id = 'pz-preview'; host.style.cssText = `position:fixed;left:0;top:0;width:${W}px;height:${H}px;background:#000;overflow:hidden;z-index:99999`; document.body.appendChild(host)
    const ref = React.createRef<PlayerRef>()
    const Comp = PersonalizationComposition as unknown as React.ComponentType<Record<string, unknown>>
    createRoot(host).render(React.createElement(Player as any, { ref, component: Comp, inputProps: built, durationInFrames: dur, compositionWidth: W, compositionHeight: H, fps, style: { width: W, height: H }, controls: false, clickToPlay: false, initiallyMuted: true, initialFrame: opts.previewFrame, acknowledgeRemotionLicense: true }))
    await new Promise((r) => setTimeout(r, 1500)); ref.current?.pause(); ref.current?.seekTo(opts.previewFrame)
    // Wait until every <video> in the preview has loaded and drawn the frame it was asked for.
    for (let i = 0; i < 60; i++) { const vs = Array.from(host.querySelectorAll('video')) as HTMLVideoElement[]; if (vs.every((v) => v.readyState >= 2 && !v.seeking)) break; await new Promise((r) => setTimeout(r, 250)) }
    await new Promise((r) => setTimeout(r, 1200))
    return { ok: true, preview: true, W, H, videos: host.querySelectorAll('video').length }
  }
  const r = await exportPersonalizedVideo({ inputProps: built as any })
  const record = {
    applied: applied.applied, failed: applied.failed, form: st.form, layerTexts: Object.fromEntries(st.layers.filter((l) => l.text).map((l) => [l.kind, l.text])), colors: st.colors, fonts: st.fonts ?? null,
    imported: st.imported, footage: { status: rec.status, url: rec.video?.url ?? null, reason: rec.reason }, spoken: discoveredVariables(found.profile, { productService: pick.name }),
    layout, layerKinds: base.layers.map((l: any) => l.kind),
    planIds: plan.map((i) => `${i.id}:${i.status}`), brand: built.brand,
  }
  if (!r.ok) return { ok: false, error: r.error, record }
  const buf = new Uint8Array(await r.blob.arrayBuffer()); let s = ''
  for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000) as any)
  return { ok: true, b64: btoa(s), bytes: buf.length, record }
}
;(window as any).ready = true
