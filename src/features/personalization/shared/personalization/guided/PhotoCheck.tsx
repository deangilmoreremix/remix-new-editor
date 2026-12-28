import { useEffect, useRef, useState } from 'react'
import type { DiscoveredAsset, DiscoveredAssetCategory } from '../types'
import {
  LocalImageClassifier, defaultConfirmImageModel, suggestCategoryChanges, transformersImageLoader, ImageClassifierError, IMAGE_MODEL,
  type CategorySuggestion,
} from '../localAI/vision/LocalImageClassifier'
import { C, hintStyle, secondaryButtonStyle, primaryButtonStyle } from './tokens'

const KIND: Record<DiscoveredAssetCategory, string> = {
  person: 'a person', logo: 'a logo', product: 'a product', service: 'a service', completed_work: 'finished work', storefront: 'a storefront',
  office: 'an interior', branded_vehicle: 'a vehicle', team: 'a team', brand: 'brand imagery', irrelevant: 'a graphic',
}

interface Props {
  assets: readonly DiscoveredAsset[]
  onCategoryChange: (id: string, category: DiscoveredAssetCategory) => void
  /** Replaceable for tests. */
  classifier?: LocalImageClassifier
}

/**
 * "Check photos on this device": an optional second opinion on what each photo shows, from a small model that runs in the browser. It lists the
 * photos it reads differently from the website's page context, each with its own Change button. Nothing is changed by the check itself.
 */
export function PhotoCheck({ assets, onCategoryChange, classifier }: Props): React.JSX.Element | null {
  const engine = useRef<LocalImageClassifier | null>(classifier ?? null)
  const abort = useRef<AbortController | null>(null)
  const mounted = useRef(true)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [found, setFound] = useState<{ list: CategorySuggestion[]; unreadable: number; checked: number } | null>(null)
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; abort.current?.abort() } }, [])
  if (assets.length === 0) return null

  const run = async () => {
    setError(null); setFound(null); setBusy('Starting…')
    engine.current ??= new LocalImageClassifier(transformersImageLoader, defaultConfirmImageModel)
    abort.current = new AbortController()
    try {
      const r = await engine.current.classify(assets, { signal: abort.current.signal, onProgress: (m) => { if (mounted.current) setBusy(m) } })
      if (!mounted.current) return
      setFound({ list: suggestCategoryChanges(assets, r.guesses), unreadable: r.unreadable, checked: r.guesses.length })
    } catch (e) {
      if (!mounted.current) return
      if (e instanceof ImageClassifierError && e.code === 'cancelled') setError(null)
      else setError(e instanceof Error ? e.message : 'The check could not run.')
    } finally { if (mounted.current) setBusy(null) }
  }
  const byId = new Map(assets.map((a) => [a.id, a]))
  const change = (s: CategorySuggestion) => { onCategoryChange(s.assetId, s.to); setFound((f) => f && { ...f, list: f.list.filter((x) => x.assetId !== s.assetId) }) }

  return (
    <div data-testid="photo-check" style={{ marginTop: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <button type="button" data-testid="photo-check-run" disabled={!!busy} onClick={() => void run()} style={{ ...secondaryButtonStyle, minHeight: 32, fontSize: 12 }}>
          {busy ? 'Checking…' : 'Check photos on this device'}
        </button>
        {busy && <button type="button" data-testid="photo-check-cancel" onClick={() => abort.current?.abort()} style={{ ...secondaryButtonStyle, minHeight: 32, fontSize: 12 }}>Cancel</button>}
        <span style={hintStyle}>{busy ?? `Optional second opinion. Runs here and is free; the first time it downloads about ${IMAGE_MODEL.sizeMB} MB. Nothing changes until you press Change.`}</span>
      </div>
      {error && <div role="alert" data-testid="photo-check-error" style={{ fontSize: 12, color: C.danger }}>{error}</div>}
      {found && (
        <div data-testid="photo-check-result" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div role="status" style={{ fontSize: 12, color: C.text }}>
            {found.list.length === 0 ? `Checked ${found.checked} photo${found.checked === 1 ? '' : 's'}: it agrees with how they are sorted.` : `${found.list.length} photo${found.list.length === 1 ? '' : 's'} may be sorted wrongly.`}
            {found.unreadable > 0 && ` ${found.unreadable} could not be read.`}
          </div>
          {found.list.map((s) => {
            const a = byId.get(s.assetId)
            return (
              <div key={s.assetId} data-testid={`photo-check-item-${s.assetId}`} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                {a && (
                  <img src={a.editedDataUrl || a.previewUrl} alt="" style={{ width: 44, height: 32, objectFit: 'cover', borderRadius: 6 }} />
                )}
                <span style={{ flex: 1, fontSize: 12, color: C.text }}>Sorted as {KIND[s.from]}; this looks like {KIND[s.to]} ({Math.round(s.score * 100)}% sure).</span>
                <button type="button" data-testid={`photo-check-change-${s.assetId}`} onClick={() => change(s)} style={{ ...primaryButtonStyle, minHeight: 28, fontSize: 11 }}>Change</button>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
