import React from 'react'
import { hintStyle, inputStyle, labelStyle } from '../tokens'
import { MOTION_DIRECTIONS, MOTION_EASINGS, MOTION_STAGGERS, type LayerMotion } from '../../preview/motionFx'
import type { PreviewLayer } from '../../preview/types'

interface Props {
  layer: PreviewLayer
  /** Sends the full new motion (or undefined to clear it). */
  onChange: (motion: LayerMotion | undefined) => void
}

const row: React.CSSProperties = { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }

/** Motion controls for one layer's animation: easing or spring, direction, distance, intensity, stagger, loop. Saved on `layer.motion`. */
export function MotionControls({ layer, onChange }: Props): React.JSX.Element {
  const motion = layer.motion ?? {}
  const isText = !['logo', 'productImage', 'serviceImage', 'design', 'endCard'].includes(layer.kind)
  const set = (patch: Partial<LayerMotion>) => {
    const next: LayerMotion = { ...motion, ...patch }
    for (const key of Object.keys(next) as (keyof LayerMotion)[]) if (next[key] === undefined) delete next[key]
    onChange(Object.keys(next).length ? next : undefined)
  }
  const easing = motion.easing ?? 'spring'
  const numberInput = (label: string, key: 'stiffness' | 'damping' | 'mass' | 'durationFrames' | 'distance' | 'intensity' | 'staggerFrames' | 'loopFrames', min: number, max: number, step: number, placeholder: string) => (
    <div>
      <label style={labelStyle}>{label}</label>
      <input
        type="number"
        aria-label={`Motion ${label}`}
        min={min}
        max={max}
        step={step}
        placeholder={placeholder}
        value={motion[key] ?? ''}
        onChange={(event) => set({ [key]: event.target.value === '' ? undefined : Number(event.target.value) })}
        style={{ ...inputStyle, minHeight: 34 }}
      />
    </div>
  )
  return (
    <div data-testid="motion-controls" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ ...labelStyle, marginBottom: 0 }}>Motion</div>
      <div style={row}>
        <div>
          <label style={labelStyle}>Easing</label>
          <select aria-label="Motion easing" value={easing} onChange={(event) => set({ easing: event.target.value === 'spring' ? undefined : (event.target.value as LayerMotion['easing']) })} style={inputStyle}>
            {MOTION_EASINGS.map((e) => <option key={e.id} value={e.id}>{e.label}</option>)}
          </select>
        </div>
        <div>
          <label style={labelStyle}>Direction</label>
          <select aria-label="Motion direction" value={motion.direction ?? ''} onChange={(event) => set({ direction: (event.target.value || undefined) as LayerMotion['direction'] })} style={inputStyle}>
            <option value="">Animation default</option>
            {MOTION_DIRECTIONS.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
          </select>
        </div>
      </div>
      {easing === 'spring' ? (
        <div style={{ ...row, gridTemplateColumns: '1fr 1fr 1fr' }}>
          {numberInput('Stiffness', 'stiffness', 20, 600, 10, 'auto')}
          {numberInput('Damping', 'damping', 2, 80, 1, 'auto')}
          {numberInput('Mass', 'mass', 0.1, 5, 0.1, 'auto')}
        </div>
      ) : (
        <div style={row}>{numberInput('Duration (frames)', 'durationFrames', 2, 240, 1, 'auto')}</div>
      )}
      <div style={row}>
        {numberInput('Distance (px)', 'distance', 0, 600, 1, 'auto')}
        {numberInput('Intensity', 'intensity', 0.2, 3, 0.1, '1')}
      </div>
      {isText ? (
        <div style={row}>
          <div>
            <label style={labelStyle}>Stagger</label>
            <select aria-label="Motion stagger" value={motion.stagger ?? ''} onChange={(event) => set({ stagger: (event.target.value || undefined) as LayerMotion['stagger'] })} style={inputStyle}>
              <option value="">Animation default</option>
              {MOTION_STAGGERS.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
            </select>
          </div>
          {numberInput('Stagger (frames)', 'staggerFrames', 0, 20, 0.5, 'auto')}
        </div>
      ) : null}
      <div style={row}>
        <div>
          <label style={labelStyle}>Repeat</label>
          <select aria-label="Motion repeat" value={motion.loop === undefined ? '' : motion.loop ? 'repeat' : 'once'} onChange={(event) => set({ loop: event.target.value === '' ? undefined : event.target.value === 'repeat' })} style={inputStyle}>
            <option value="">Animation default</option>
            <option value="repeat">Repeat</option>
            <option value="once">Play once</option>
          </select>
        </div>
        {numberInput('Repeat every (frames)', 'loopFrames', 8, 600, 1, '60')}
      </div>
      <p style={hintStyle}>Leave a field empty to use the animation&apos;s own value. Pulse and Float repeat by default; Shake and Glitch replay in bursts. Choose Play once to settle after one cycle.</p>
      {layer.motion ? (
        <button type="button" onClick={() => onChange(undefined)} style={{ ...inputStyle, minHeight: 30, cursor: 'pointer', width: 'auto', justifySelf: 'start' }}>Reset motion</button>
      ) : null}
    </div>
  )
}
