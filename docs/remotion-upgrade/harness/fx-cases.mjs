// Product-composition cases for the effects matrix: each patches the settings the editor's Look panel / layer effects write.
const L = (look) => ({ settings: { look } })
const N = { exposure: 0, contrast: 1, saturation: 1, temperature: 0, tint: 0, blur: 0, vignette: 0 }
const still = { animation: 'none', animationDelay: 0, opacity: 1, visible: true }
// Effects go on the picture AND on the headline, so image and text layers are both exercised.
const fxLayer = (effects) => ({ layerPatch: { productImage: { ...still, effects }, headline: { ...still, effects, color: '#ffffff' } } })
const baseLayer = { layerPatch: { productImage: { ...still }, headline: { ...still, color: '#ffffff' } } }
const imgStyle = (s) => ({ layerPatch: { productImage: { ...still, imageStyle: { radius: 0.12, fit: 'contain', cropX: 0.5, cropY: 0.5, borderWidth: 0, borderColor: '#ffffff', fill: null, ...s } }, headline: { ...still } } })
import fs from 'node:fs'
const LOTTIE = JSON.parse(fs.readFileSync(new URL('./fixtures/spin-square.json', import.meta.url), 'utf8'))
const sh = (kind, over) => ({ id: `s-${kind}`, kind, visible: true, x: 0.5, y: 0.5, width: 0.2, height: 0.2, rotation: 0, opacity: 1, fill: '#ffffff', stroke: 'none', strokeWidth: 0, cornerRadius: 0.2, points: 6, innerRatio: 0.45, startFrame: 0, animation: 'none', animationDelay: 0, ...over })
const SHAPES = [
  sh('rect', { x: 0.1, y: 0.15, width: 0.12, height: 0.1, fill: '#ef4444' }),
  sh('rounded-rect', { x: 0.25, y: 0.15, width: 0.12, height: 0.1, fill: '#f97316', cornerRadius: 0.4 }),
  sh('circle', { x: 0.4, y: 0.15, width: 0.1, height: 0.1, fill: '#eab308', stroke: '#111111', strokeWidth: 8 }),
  sh('ellipse', { x: 0.55, y: 0.15, width: 0.14, height: 0.08, fill: '#22c55e' }),
  sh('triangle', { x: 0.7, y: 0.15, width: 0.1, height: 0.1, fill: '#06b6d4', rotation: 20 }),
  sh('polygon', { x: 0.85, y: 0.15, width: 0.1, height: 0.1, fill: '#6366f1', points: 6, opacity: 0.6 }),
  sh('star', { x: 0.1, y: 0.45, width: 0.12, height: 0.12, fill: '#facc15', stroke: '#92400e', strokeWidth: 6, points: 5 }),
  sh('arrow', { x: 0.3, y: 0.45, width: 0.18, height: 0.1, fill: '#ec4899', rotation: -15 }),
  sh('line', { x: 0.55, y: 0.45, width: 0.2, height: 0, fill: 'none', stroke: '#ffffff', strokeWidth: 10, rotation: 10 }),
  sh('divider', { x: 0.82, y: 0.45, width: 0.2, height: 0, fill: 'none', stroke: '#fde047', strokeWidth: 4 }),
  sh('progress-bar', { x: 0.25, y: 0.75, width: 0.4, height: 0.03, fill: '#22c55e', trackColor: 'rgba(255,255,255,0.3)', value: 70, drawIn: 30 }),
  sh('counter', { x: 0.75, y: 0.75, width: 0.3, height: 0.1, fill: '#ffffff', from: 0, to: 1250, decimals: 0, prefix: '$', suffix: '+', fontSize: 0.07, fontWeight: 800, drawIn: 30 }),
]
const noText = { layerPatch: { productImage: { visible: false }, headline: { visible: false }, businessName: { visible: false }, cta: { visible: false }, tagline: { visible: false }, offer: { visible: false }, logo: { visible: false } } }
const SHAPE_CASES = [
  { id: 'shapes-none', label: 'shapes: none', ...noText },
  { id: 'shapes-all', label: 'shapes: all kinds, settled (frame 90)', ...noText, frame: 90, settings: { shapes: SHAPES } },
  { id: 'shapes-draw-mid', label: 'shapes: line draw-in at 50% (frame 15 of 30)', ...noText, frame: 15, settings: { shapes: [sh('line', { x: 0.5, y: 0.3, width: 0.6, fill: 'none', stroke: '#ffffff', strokeWidth: 12, drawIn: 30 }), sh('star', { x: 0.5, y: 0.65, width: 0.3, height: 0.3, fill: '#facc15', stroke: '#ffffff', strokeWidth: 10, drawIn: 30 })] } },
  { id: 'shapes-counter-mid', label: 'shapes: counter + bar mid-count (frame 15 of 30)', ...noText, frame: 15, settings: { shapes: SHAPES.slice(-2) } },
  { id: 'shapes-916', label: 'shapes: 9:16 aspect', ...noText, aspect: '9:16', frame: 90, settings: { shapes: SHAPES } },
  { id: 'lottie-f15', label: 'lottie spin-square frame 15', ...noText, frame: 15, settings: { lotties: [{ id: 'l1', name: 'spin', data: LOTTIE, visible: true, x: 0.5, y: 0.5, width: 0.4, rotation: 0, opacity: 1, speed: 1, loop: true, startFrame: 0, animation: 'none' }] } },
  { id: 'lottie-f45', label: 'lottie spin-square frame 45', ...noText, frame: 45, settings: { lotties: [{ id: 'l1', name: 'spin', data: LOTTIE, visible: true, x: 0.5, y: 0.5, width: 0.4, rotation: 0, opacity: 1, speed: 1, loop: true, startFrame: 0, animation: 'none' }] } },
  { id: 'lottie-xform', label: 'lottie frame 15, rotated 30 deg, opacity .6, off-centre', ...noText, frame: 15, settings: { lotties: [{ id: 'l1', name: 'spin', data: LOTTIE, visible: true, x: 0.3, y: 0.4, width: 0.3, rotation: 30, opacity: 0.6, speed: 1, loop: true, startFrame: 0, animation: 'none' }] } },
  { id: 'lottie-loop', label: 'lottie loop: frame 75 = frame 15 of 2nd pass', ...noText, frame: 75, settings: { lotties: [{ id: 'l1', name: 'spin', data: LOTTIE, visible: true, x: 0.5, y: 0.5, width: 0.4, rotation: 0, opacity: 1, speed: 1, loop: true, startFrame: 0, animation: 'none' }] } },
  { id: 'lottie-speed2', label: 'lottie speed 2: frame 15 shows animation frame 30', ...noText, frame: 15, settings: { lotties: [{ id: 'l1', name: 'spin', data: LOTTIE, visible: true, x: 0.5, y: 0.5, width: 0.4, rotation: 0, opacity: 1, speed: 2, loop: true, startFrame: 0, animation: 'none' }] } },
  { id: 'lottie-start30', label: 'lottie start 30: frame 15 shows nothing', ...noText, frame: 15, settings: { lotties: [{ id: 'l1', name: 'spin', data: LOTTIE, visible: true, x: 0.5, y: 0.5, width: 0.4, rotation: 0, opacity: 1, speed: 1, loop: true, startFrame: 30, animation: 'none' }] } },
]
// A whole 5 s project with animated shapes and a Lottie clip: exported as a real MP4, decoded with ffmpeg.
const VIDEO_SHAPES = [
  sh('line', { id: 's-line', x: 0.5, y: 0.2, width: 0.6, fill: 'none', stroke: '#ffffff', strokeWidth: 12, drawIn: 60, startFrame: 0 }),
  sh('star', { id: 's-star', x: 0.2, y: 0.6, width: 0.2, height: 0.2, fill: '#facc15', stroke: '#ffffff', strokeWidth: 8, drawIn: 45, animation: 'pop', rotation: 12 }),
  sh('progress-bar', { id: 's-bar', x: 0.5, y: 0.85, width: 0.6, height: 0.03, fill: '#22c55e', trackColor: 'rgba(255,255,255,0.3)', value: 75, drawIn: 90 }),
  sh('counter', { id: 's-count', x: 0.78, y: 0.6, width: 0.3, fill: '#ffffff', from: 0, to: 1250, prefix: '$', suffix: '+', fontSize: 0.08, drawIn: 90 }),
]
export const VIDEO_CASES = [
  { id: 'vid-shapes-lottie', label: 'MP4: shapes + lottie', ...noText, settings: { shapes: VIDEO_SHAPES, lotties: [{ id: 'l1', name: 'spin', data: LOTTIE, visible: true, x: 0.5, y: 0.5, width: 0.3, rotation: 0, opacity: 1, speed: 1, loop: true, startFrame: 0, animation: 'none' }] } },
]
export const CASES = [
  { id: 'look-neutral', label: 'look: none', ...baseLayer },
  { id: 'look-exposure+', label: 'look: exposure +1', ...L({ ...N, exposure: 1 }), ...baseLayer },
  { id: 'look-exposure-', label: 'look: exposure -1', ...L({ ...N, exposure: -1 }), ...baseLayer },
  { id: 'look-contrast', label: 'look: contrast 1.5', ...L({ ...N, contrast: 1.5 }), ...baseLayer },
  { id: 'look-saturation0', label: 'look: saturation 0', ...L({ ...N, saturation: 0 }), ...baseLayer },
  { id: 'look-saturation2', label: 'look: saturation 2', ...L({ ...N, saturation: 2 }), ...baseLayer },
  { id: 'look-temp-warm', label: 'look: temperature +1 (warm)', ...L({ ...N, temperature: 1 }), ...baseLayer },
  { id: 'look-temp-cool', label: 'look: temperature -1 (cool)', ...L({ ...N, temperature: -1 }), ...baseLayer },
  { id: 'look-tint-magenta', label: 'look: tint +1 (magenta)', ...L({ ...N, tint: 1 }), ...baseLayer },
  { id: 'look-tint-green', label: 'look: tint -1 (green)', ...L({ ...N, tint: -1 }), ...baseLayer },
  { id: 'look-blur', label: 'look: blur 8', ...L({ ...N, blur: 8 }), ...baseLayer },
  { id: 'look-vignette', label: 'look: vignette 1', ...L({ ...N, vignette: 1 }), ...baseLayer },
  { id: 'look-overlay', label: 'look: color overlay', ...L({ ...N, overlay: { color: '#ff7a3d', opacity: 0.5 } }), ...baseLayer },
  { id: 'look-stylize-rgb', label: 'look: stylize RGB split 0.6', ...L({ ...N, stylize: { kind: 'rgb-split', amount: 0.6 } }), ...baseLayer },
  { id: 'look-stylize-scanlines', label: 'look: stylize scanlines 0.7', ...L({ ...N, stylize: { kind: 'scanlines', amount: 0.7 } }), ...baseLayer },
  { id: 'look-stylize-pixelate', label: 'look: stylize pixelate 0.4', ...L({ ...N, stylize: { kind: 'pixelate', amount: 0.4 } }), ...baseLayer },
  { id: 'look-light-leak', label: 'look: light leak (frame 30 of 60)', ...L({ ...N, lightLeak: { seed: 3, hueShift: 0, strength: 0.8, startFrame: 0, durationInFrames: 60 } }), ...baseLayer, frame: 30 },
  { id: 'look-light-leak-hue', label: 'look: light leak, hue shift 180', ...L({ ...N, lightLeak: { seed: 7, hueShift: 180, strength: 0.8, startFrame: 0, durationInFrames: 60 } }), ...baseLayer, frame: 30 },
  // Slice export2 (FX-010): the same leak drawn by the official @remotion/effects lightLeak() (engine 'effects').
  { id: 'look-light-leak-effects', label: 'look: light leak, @remotion/effects engine (frame 30 of 60)', ...L({ ...N, lightLeak: { seed: 3, hueShift: 0, strength: 0.8, startFrame: 0, durationInFrames: 60, engine: 'effects' } }), ...baseLayer, frame: 30 },
  { id: 'look-light-leak-effects-hue', label: 'look: light leak, @remotion/effects engine, hue shift 180', ...L({ ...N, lightLeak: { seed: 7, hueShift: 180, strength: 0.8, startFrame: 0, durationInFrames: 60, engine: 'effects' } }), ...baseLayer, frame: 30 },
  { id: 'look-ll-classic-f4', label: 'leak classic frame 4', ...L({ ...N, lightLeak: { seed: 5, hueShift: 40, strength: 0.8, startFrame: 0, durationInFrames: 60 } }), ...baseLayer, frame: 4 },
  { id: 'look-ll-effects-f4', label: 'leak effects frame 4', ...L({ ...N, lightLeak: { seed: 5, hueShift: 40, strength: 0.8, startFrame: 0, durationInFrames: 60, engine: 'effects' } }), ...baseLayer, frame: 4 },
  { id: 'look-ll-classic-f12', label: 'leak classic frame 12', ...L({ ...N, lightLeak: { seed: 5, hueShift: 40, strength: 0.8, startFrame: 0, durationInFrames: 60 } }), ...baseLayer, frame: 12 },
  { id: 'look-ll-effects-f12', label: 'leak effects frame 12', ...L({ ...N, lightLeak: { seed: 5, hueShift: 40, strength: 0.8, startFrame: 0, durationInFrames: 60, engine: 'effects' } }), ...baseLayer, frame: 12 },
  { id: 'look-ll-classic-f48', label: 'leak classic frame 48', ...L({ ...N, lightLeak: { seed: 5, hueShift: 40, strength: 0.8, startFrame: 0, durationInFrames: 60 } }), ...baseLayer, frame: 48 },
  { id: 'look-ll-effects-f48', label: 'leak effects frame 48', ...L({ ...N, lightLeak: { seed: 5, hueShift: 40, strength: 0.8, startFrame: 0, durationInFrames: 60, engine: 'effects' } }), ...baseLayer, frame: 48 },
  { id: 'look-ll-classic-f58', label: 'leak classic frame 58', ...L({ ...N, lightLeak: { seed: 5, hueShift: 40, strength: 0.8, startFrame: 0, durationInFrames: 60 } }), ...baseLayer, frame: 58 },
  { id: 'look-ll-effects-f58', label: 'leak effects frame 58', ...L({ ...N, lightLeak: { seed: 5, hueShift: 40, strength: 0.8, startFrame: 0, durationInFrames: 60, engine: 'effects' } }), ...baseLayer, frame: 58 },
  { id: 'look-neutral-f30', label: 'look: none (frame 30)', ...baseLayer, frame: 30 },
  { id: 'look-hue', label: 'look: hue shift 90', ...L({ ...N, hue: 90 }), ...baseLayer },
  { id: 'look-grayscale', label: 'look: grayscale 1', ...L({ ...N, grayscale: 1 }), ...baseLayer },
  { id: 'look-sepia', label: 'look: sepia 1', ...L({ ...N, sepia: 1 }), ...baseLayer },
  { id: 'look-grain', label: 'look: film grain 1', ...L({ ...N, grain: 1 }), ...baseLayer },
  { id: 'look-preset-cinematic', label: 'look: preset cinematic', ...L({ exposure: -0.1, contrast: 1.12, saturation: 0.9, temperature: 0.15, tint: 0, blur: 0, vignette: 0.45 }), ...baseLayer },
  { id: 'layer-brightness', label: 'layer: brightness 1.6', ...fxLayer({ brightness: 1.6, contrast: 1, saturation: 1, blur: 0 }) },
  { id: 'layer-contrast', label: 'layer: contrast 1.8', ...fxLayer({ brightness: 1, contrast: 1.8, saturation: 1, blur: 0 }) },
  { id: 'layer-saturation', label: 'layer: saturation 0', ...fxLayer({ brightness: 1, contrast: 1, saturation: 0, blur: 0 }) },
  { id: 'layer-blur', label: 'layer: blur 6', ...fxLayer({ brightness: 1, contrast: 1, saturation: 1, blur: 6 }) },
  { id: 'layer-glow', label: 'layer: glow', ...fxLayer({ brightness: 1, contrast: 1, saturation: 1, blur: 0, glow: { color: '#ff00ff', amount: 1 } }) },
  { id: 'layer-shadow', label: 'layer: shadow', ...fxLayer({ brightness: 1, contrast: 1, saturation: 1, blur: 0, shadow: 1 }) },
  { id: 'layer-neutral', label: 'layer: none', ...baseLayer },
  { id: 'imgstyle-neutral', label: 'image style: rounded rect, no shadow', ...imgStyle({ shape: 'rounded-rect', shadow: 'none' }) },
  { id: 'imgstyle-circle', label: 'image mask: circle', ...imgStyle({ shape: 'circle', shadow: 'none' }) },
  { id: 'imgstyle-pill', label: 'image mask: pill', ...imgStyle({ shape: 'pill', shadow: 'none' }) },
  { id: 'imgstyle-soft-mask', label: 'image mask: feathered (mask-image)', ...imgStyle({ shape: 'blob', shadow: 'none', mask: 'soft' }) },
  { id: 'imgstyle-shadow', label: 'image shadow: medium', ...imgStyle({ shape: 'rounded-rect', shadow: 'medium' }) },
  { id: 'imgstyle-glow', label: 'image glow', ...imgStyle({ shape: 'rounded-rect', shadow: 'none', glow: '#ff00ff' }) },
  ...SHAPE_CASES,
]
