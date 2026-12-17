import { useMemo, useRef, useState } from 'react'
import { Languages } from 'lucide-react'
import { useDemoPersonalize } from '../DemoPersonalizeProvider'
import { discoveredVariables } from '../profileSuggestions'
import { C, badgeStyle, hintStyle, inputStyle, labelStyle, panelStyle, primaryButtonStyle, secondaryButtonStyle } from './tokens'
import { profileFromClient } from '../registry/variableRegistry'
import { usePlanSelection, withFeaturedItem } from '../planUiStore'
import {
  LANGUAGE_NAMES, LocalTranslationEngine, TranslationError, defaultConfirmDownload, transformersLoader, verifiedPairs, type LangCode, type TranslateResult,
} from '../localAI/translation/LocalTranslationEngine'

/**
 * Translate a line of text (overlay, caption, CTA) in the browser, free. Names are protected, the result is always editable, and a translation that
 * lost a name is flagged instead of being offered as good. Only language pairs that were verified in a real browser appear here.
 * Translated SPEECH is not offered: the local voices are English only.
 */
export function TranslatePanel({ defaultOpen = false }: { defaultOpen?: boolean } = {}): React.JSX.Element {
  const { clientForm = {}, discoveredProfile = null } = useDemoPersonalize()
  const [featured] = usePlanSelection()
  const profile = useMemo(() => profileFromClient(clientForm, discoveredVariables(discoveredProfile, withFeaturedItem(clientForm as { productService?: string }, featured) as never)), [clientForm, featured, discoveredProfile])
  const engine = useRef<LocalTranslationEngine | null>(null)
  const pairs = useMemo(() => verifiedPairs(), [])
  const sources = useMemo(() => [...new Set(pairs.map((p) => p.from))], [pairs])
  const [open, setOpen] = useState(defaultOpen)
  const [from, setFrom] = useState<LangCode>('en')
  const targets = pairs.filter((p) => p.from === from).map((p) => p.to)
  const [to, setTo] = useState<LangCode>('es')
  const [text, setText] = useState('Hi {{first_name}}, I made this video for {{business_name}}. Book your free estimate today.')
  const [out, setOut] = useState('')
  const [result, setResult] = useState<TranslateResult | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const ctl = useRef<AbortController | null>(null)

  const changeFrom = (f: LangCode) => { setFrom(f); const t = pairs.filter((p) => p.from === f).map((p) => p.to); if (!t.includes(to)) setTo(t[0]) }

  const translate = async () => {
    setError(null); setResult(null); setCopied(false); ctl.current = new AbortController()
    engine.current ??= new LocalTranslationEngine(transformersLoader, defaultConfirmDownload)
    setBusy('Translating…')
    try {
      const r = await engine.current.translate({ template: text, profile, from, to, signal: ctl.current.signal, onProgress: (m) => setBusy(m) })
      setResult(r); setOut(r.text)
    } catch (e) {
      if (e instanceof TranslationError && e.code === 'cancelled') return
      setError(e instanceof Error ? e.message : String(e))
    } finally { setBusy(null) }
  }

  const copy = async () => {
    try { await navigator.clipboard.writeText(out); setCopied(true) } catch { setError('Could not copy. Select the text and copy it manually.') }
  }

  return (
    <div data-testid="translate-panel" style={{ ...panelStyle, padding: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <Languages size={14} color={C.cyan} aria-hidden />
        <button type="button" data-testid="translate-toggle" aria-expanded={open} onClick={() => setOpen((v) => !v)} style={{ ...secondaryButtonStyle, minHeight: 28, fontSize: 11, padding: '0 10px', flex: 1, textAlign: 'left' }}>Translate text</button>
        <span style={badgeStyle('green')} title="Runs in your browser: no credits, nothing uploaded">Free local</span>
      </div>
      {open && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <label style={labelStyle} htmlFor="translate-src">Text (variables allowed)</label>
          <textarea id="translate-src" data-testid="translate-src" rows={3} value={text} onChange={(e) => setText(e.target.value)} style={{ ...inputStyle, padding: 8, resize: 'vertical' }} />
          <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
            <select data-testid="translate-from" aria-label="From" value={from} onChange={(e) => changeFrom(e.target.value as LangCode)} style={{ ...inputStyle, minHeight: 28, width: 'auto', fontSize: 11 }}>
              {sources.map((l) => <option key={l} value={l}>{LANGUAGE_NAMES[l]}</option>)}
            </select>
            <span style={hintStyle}>to</span>
            <select data-testid="translate-to" aria-label="To" value={to} onChange={(e) => setTo(e.target.value as LangCode)} style={{ ...inputStyle, minHeight: 28, width: 'auto', fontSize: 11 }}>
              {targets.map((l) => <option key={l} value={l}>{LANGUAGE_NAMES[l]}</option>)}
            </select>
            <button type="button" data-testid="translate-run" disabled={busy !== null || !text.trim()} onClick={() => void translate()} style={{ ...primaryButtonStyle, minHeight: 28, fontSize: 11, padding: '0 12px' }}>{busy ?? 'Translate'}</button>
            {busy && <button type="button" data-testid="translate-cancel" onClick={() => ctl.current?.abort()} style={{ ...secondaryButtonStyle, minHeight: 28, fontSize: 11 }}>Cancel</button>}
          </div>
          {result && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {result.lost.length > 0 && <div role="alert" data-testid="translate-lost" style={{ color: '#fcd34d', fontSize: 11 }}>The translation lost: {result.lost.join(', ')}. Fix the text below before using it.</div>}
              {(result.quality?.length ?? 0) > 0 && <div role="alert" data-testid="translate-quality" style={{ color: '#fcd34d', fontSize: 11 }}>{(result.quality ?? []).map((q) => q.message).join(' ')} Check and fix the text below before using it.</div>}
              <label style={labelStyle} htmlFor="translate-out">Translation (edit it, machine translation can miss domain words like “quote” or “appointment”)</label>
              <textarea id="translate-out" data-testid="translate-out" rows={3} value={out} onChange={(e) => setOut(e.target.value)} style={{ ...inputStyle, padding: 8, resize: 'vertical' }} />
              <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                <button type="button" data-testid="translate-copy" onClick={() => void copy()} style={{ ...secondaryButtonStyle, minHeight: 26, fontSize: 11, padding: '0 10px' }}>{copied ? 'Copied' : 'Copy'}</button>
                {result.attribution && <span data-testid="translate-attribution" style={hintStyle}>{result.attribution}</span>}
              </div>
            </div>
          )}
          {error && <div role="alert" data-testid="translate-error" style={{ color: '#fca5a5', fontSize: 11 }}>{error}</div>}
          <p style={{ ...hintStyle, margin: 0 }}>Free, in your browser (OPUS-MT, one-time download of about 110 MB per language pair, asked first). Spoken translation is not available yet: the local voices are English only.</p>
        </div>
      )}
    </div>
  )
}
