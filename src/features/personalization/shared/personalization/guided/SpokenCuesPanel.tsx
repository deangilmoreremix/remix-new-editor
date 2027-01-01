'use client'

import { useMemo, useState } from 'react'
import { Clock3, Plus, Trash2 } from 'lucide-react'
import { useDemoPersonalize } from '../DemoPersonalizeProvider'
import { C, hintStyle, inputStyle, labelStyle, secondaryButtonStyle } from './tokens'
import { listOverlayItems } from '../preview/overlayItems'
import { MAX_SPOKEN_CUES, SPOKEN_CUE_KINDS, correctSpokenCue, itemPatchesFor, planSpokenCues, type SpokenCue, type SpokenCueKind } from '../localAI/speech/spokenCues'

/**
 * Show when spoken: tie a price, a testimonial, a lower third, a motion graphic, a transition, a product demonstration clip or a
 * picture-in-picture clip to the words that introduce it. The start is the matched word's own start from the measured narration timing;
 * the milliseconds box moves one cue earlier or later by hand. Saved with the project (`settings.spokenCues`); preview and export read
 * the same layer and item start frames this panel writes.
 */
export function SpokenCuesPanel(): React.JSX.Element {
  const { previewSettings, updatePreviewComposition, updatePreviewLayer } = useDemoPersonalize()
  const cues: SpokenCue[] = previewSettings.spokenCues ?? []
  const [kind, setKind] = useState<SpokenCueKind>('price')
  const [phrase, setPhrase] = useState('')
  const [target, setTarget] = useState('')
  const [note, setNote] = useState<string | null>(null)
  const fps = previewSettings.fps > 0 ? previewSettings.fps : 30
  const items = useMemo(() => listOverlayItems({ shapes: previewSettings.shapes, lotties: previewSettings.lotties, videoLayers: previewSettings.videoLayers, width: previewSettings.width, height: previewSettings.height }), [previewSettings.shapes, previewSettings.lotties, previewSettings.videoLayers])
  const track = (previewSettings.audioTracks ?? []).find((t) => t.kind === 'voiceover' && t.speech)
  const def = SPOKEN_CUE_KINDS.find((k) => k.id === kind)!
  const choices: Array<{ id: string; label: string }> = def.target === 'text'
    ? previewSettings.layers.filter((l) => l.kind !== 'endCard' && l.kind !== 'logo' && l.kind !== 'productImage' && l.kind !== 'serviceImage' && l.kind !== 'design').map((l) => ({ id: l.id, label: `Text: ${l.kind}${l.text ? ` (${l.text.slice(0, 24)})` : ''}` }))
    : items.filter((x) => (def.target === 'video' ? x.source === 'video' : kind === 'motionGraphic' ? x.source !== 'video' : true)).map((x) => ({ id: x.id, label: `${x.source === 'video' ? 'Clip' : x.source === 'lottie' ? 'Animation' : 'Shape'}: ${x.label}` }))
  const plan = useMemo(() => (track?.speech && cues.length
    ? planSpokenCues(cues, { layers: previewSettings.layers, items: { shapes: previewSettings.shapes, lotties: previewSettings.lotties, videoLayers: previewSettings.videoLayers, width: previewSettings.width, height: previewSettings.height }, info: track.speech, trackStartSec: track.start, fps, totalFrames: previewSettings.durationInFrames })
    : null), [cues, track, previewSettings.layers, previewSettings.shapes, previewSettings.lotties, previewSettings.videoLayers, previewSettings.durationInFrames, fps])

  const write = (next: SpokenCue[]) => updatePreviewComposition({ spokenCues: next.length ? next : undefined })
  /** Writes the plan's start frames onto the layers and items (what the preview and the export draw). */
  const apply = (list: SpokenCue[]) => {
    if (!track?.speech) { setNote('Add a voiceover first: the words it speaks decide when each item appears.'); return }
    const p = planSpokenCues(list, { layers: previewSettings.layers, items: { shapes: previewSettings.shapes, lotties: previewSettings.lotties, videoLayers: previewSettings.videoLayers, width: previewSettings.width, height: previewSettings.height }, info: track.speech, trackStartSec: track.start, fps, totalFrames: previewSettings.durationInFrames })
    p.layerPatches.forEach((x) => updatePreviewLayer(x.layerId, x.patch))
    const itemPatch = itemPatchesFor(p, { shapes: previewSettings.shapes, lotties: previewSettings.lotties, videoLayers: previewSettings.videoLayers, width: previewSettings.width, height: previewSettings.height })
    if (Object.keys(itemPatch).length) updatePreviewComposition(itemPatch)
    setNote(p.skipped ?? ([...p.rows.map((r) => `${r.phrase}: ${r.startSec.toFixed(2)} s (word at ${r.wordStartSec.toFixed(2)} s, ${r.deltaMs > 0 ? '+' : ''}${r.deltaMs} ms)`), ...p.missing.map((m) => `${m.id}: ${m.reason}`)].join('. ') || 'Nothing to place.'))
  }
  const add = () => {
    const t = target || choices[0]?.id
    if (!phrase.trim() || !t) { setNote('Type the spoken words and pick what should appear.'); return }
    if (cues.length >= MAX_SPOKEN_CUES) { setNote(`A project keeps at most ${MAX_SPOKEN_CUES} cues.`); return }
    const next = [...cues, { id: `cue-${Date.now().toString(36)}-${cues.length}`, kind, targetId: t, phrase: phrase.trim() }]
    write(next); setPhrase(''); apply(next)
  }

  return (
    <div data-testid="spoken-cues" style={{ marginTop: 12 }}>
      <div style={{ ...labelStyle, marginBottom: 6, display: 'flex', alignItems: 'center', gap: 6 }}><Clock3 size={12} /> Show when spoken</div>
      <p style={{ ...hintStyle, margin: '0 0 6px' }}>Each item below appears when its words are spoken in the voiceover. Use the milliseconds box to nudge one by hand.</p>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
        <select aria-label="What appears" data-testid="spoken-cue-kind" value={kind} onChange={(e) => { setKind(e.target.value as SpokenCueKind); setTarget('') }} style={{ ...inputStyle, minHeight: 28, fontSize: 11, width: 'auto' }}>
          {SPOKEN_CUE_KINDS.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}
        </select>
        <select aria-label="Which item" data-testid="spoken-cue-target" value={target || choices[0]?.id || ''} onChange={(e) => setTarget(e.target.value)} style={{ ...inputStyle, minHeight: 28, fontSize: 11, width: 'auto', maxWidth: 220 }}>
          {choices.length ? choices.map((c) => <option key={c.id} value={c.id}>{c.label}</option>) : <option value="">(none in this video)</option>}
        </select>
        <input aria-label="Spoken words" data-testid="spoken-cue-phrase" value={phrase} onChange={(e) => setPhrase(e.target.value)} placeholder="when these words are spoken" style={{ ...inputStyle, minHeight: 28, fontSize: 11, flex: 1, minWidth: 140 }} />
        <button type="button" data-testid="spoken-cue-add" onClick={add} style={{ ...secondaryButtonStyle, minHeight: 28, fontSize: 10, padding: '0 10px', display: 'inline-flex', alignItems: 'center', gap: 5 }}><Plus size={11} /> Add</button>
      </div>
      {cues.length > 0 && (
        <div style={{ display: 'grid', gap: 4, marginTop: 8 }}>
          {cues.map((c) => {
            const row = plan?.rows.find((r) => r.id === c.id)
            const miss = plan?.missing.find((m) => m.id === c.id)
            return (
              <div key={c.id} data-testid="spoken-cue-row" data-cue-id={c.id} style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap', fontSize: 11, color: C.text }}>
                <span style={{ minWidth: 110 }}>{SPOKEN_CUE_KINDS.find((k) => k.id === c.kind)?.label}: “{c.phrase}”</span>
                <label style={{ display: 'inline-flex', gap: 4, alignItems: 'center' }}>
                  <span style={{ color: C.muted }}>nudge (ms)</span>
                  <input aria-label={`Nudge ${c.phrase} in milliseconds`} data-testid="spoken-cue-offset" type="number" step="20" min="-5000" max="5000" defaultValue={c.offsetMs ?? 0} key={`${c.id}-${c.offsetMs ?? 0}`}
                    onBlur={(e) => { const next = correctSpokenCue(cues, c.id, Number(e.target.value)); write(next); apply(next) }} style={{ ...inputStyle, minHeight: 26, fontSize: 11, width: 76 }} />
                </label>
                <span data-testid="spoken-cue-time" style={{ color: miss ? C.danger : C.muted }}>{row ? `appears at ${row.startSec.toFixed(2)} s (word starts ${row.wordStartSec.toFixed(2)} s, ${row.deltaMs > 0 ? '+' : ''}${row.deltaMs} ms)` : miss ? miss.reason : 'add a voiceover to time it'}</span>
                <button type="button" aria-label={`Remove the ${c.phrase} cue`} data-testid="spoken-cue-remove" onClick={() => write(cues.filter((x) => x.id !== c.id))} style={{ ...secondaryButtonStyle, minHeight: 24, fontSize: 10, padding: '0 8px' }}><Trash2 size={10} /></button>
              </div>
            )
          })}
          <div><button type="button" data-testid="spoken-cue-apply" onClick={() => apply(cues)} style={{ ...secondaryButtonStyle, minHeight: 28, fontSize: 10, padding: '0 10px' }}>Place them at the spoken words</button></div>
        </div>
      )}
      {note && <p data-testid="spoken-cue-note" style={{ ...hintStyle, margin: '6px 0 0', color: C.text }}>{note}</p>}
    </div>
  )
}
