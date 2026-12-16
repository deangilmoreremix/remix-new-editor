import React from 'react'
import { hintStyle, inputStyle, labelStyle } from '../tokens'
import { MAX_SCENE_TRANSITION_FRAMES, SCENE_TRANSITIONS, type SceneTransition } from '../../preview/sceneTransition'

interface Props {
  value: SceneTransition | undefined
  onChange: (next: SceneTransition | undefined) => void
}

/** Picks how the opening / closing scene blends with the video (a hard cut by default). Saved on `settings.sceneTransition`. */
export function SceneTransitionControl({ value, onChange }: Props): React.JSX.Element {
  return (
    <div data-testid="scene-transition-control" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ ...labelStyle, marginBottom: 0 }}>Scene transition</div>
      <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr', gap: 8 }}>
        <div>
          <label style={labelStyle}>Style</label>
          <select
            aria-label="Scene transition style"
            value={value?.id ?? ''}
            onChange={(event) => onChange(event.target.value ? { id: event.target.value as SceneTransition['id'], durationFrames: value?.durationFrames ?? 15, timing: value?.timing ?? 'linear' } : undefined)}
            style={inputStyle}
          >
            <option value="">Hard cut</option>
            {SCENE_TRANSITIONS.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
          </select>
        </div>
        <div>
          <label style={labelStyle}>Frames</label>
          <input
            type="number"
            aria-label="Scene transition frames"
            min={2}
            max={MAX_SCENE_TRANSITION_FRAMES}
            disabled={!value}
            value={value?.durationFrames ?? ''}
            onChange={(event) => value && onChange({ ...value, durationFrames: Math.min(MAX_SCENE_TRANSITION_FRAMES, Math.max(2, Number(event.target.value) || 2)) })}
            style={{ ...inputStyle, minHeight: 34 }}
          />
        </div>
        <div>
          <label style={labelStyle}>Timing</label>
          <select aria-label="Scene transition timing" disabled={!value} value={value?.timing ?? 'linear'} onChange={(event) => value && onChange({ ...value, timing: event.target.value === 'spring' ? 'spring' : 'linear' })} style={inputStyle}>
            <option value="linear">Linear</option>
            <option value="spring">Spring</option>
          </select>
        </div>
      </div>
      <p style={hintStyle}>The scene is held over the video for these frames while the video is revealed. The video, its sound and your overlays keep their timing.</p>
    </div>
  )
}
