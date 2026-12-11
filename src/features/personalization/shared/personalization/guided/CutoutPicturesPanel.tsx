'use client'

import { useDemoPersonalize } from '../DemoPersonalizeProvider'
import { MAX_ADDED_IMAGES, findAddedImageLayers } from '../preview/presets'
import { imageAssetUrl } from './overlayGeometry'
import { C, badgeStyle, hintStyle, labelStyle, secondaryButtonStyle, softPanelStyle } from './tokens'

const checkerboard = 'repeating-conic-gradient(#3a3a3a 0% 25%, #222 0% 50%) 50% / 10px 10px'

/**
 * Pictures whose background was removed (Step 1's Asset finder), put on the video as their own layer.
 * Once added, a picture is dragged, resized and turned directly on the video like any other layer. Free and
 * in the browser: nothing is uploaded and no credits are used. Rendered in Step 4 next to the designs.
 */
export function CutoutPicturesPanel(): React.JSX.Element | null {
  const { assets, previewSettings, addImageLayer, removeImageLayer, addedImageError } = useDemoPersonalize()
  const library = [...(assets?.logos ?? []), ...(assets?.products ?? [])]
  const addedImages = findAddedImageLayers(previewSettings)
  const cutouts = library.filter((a) => (a.hasTransparency || a.edited) && imageAssetUrl(a))
  if (library.length === 0 && addedImages.length === 0) return null
  const full = addedImages.length >= MAX_ADDED_IMAGES

  return (
    <div data-testid="cutout-pictures-panel" style={{ marginBottom: 14 }}>
      <div style={{ ...labelStyle, marginBottom: 6 }}>Your cutout pictures</div>
      {cutouts.length === 0 ? (
        <p data-testid="cutout-empty" style={{ ...hintStyle, marginTop: 0 }}>
          No cutouts yet. Remove a picture&apos;s background in the Asset finder (Step 1) and it appears here, ready to place anywhere on the video.
        </p>
      ) : (
        <ul style={{ listStyle: 'none', margin: '0 0 8px', padding: 0, display: 'grid', gap: 6 }}>
          {cutouts.map((a) => (
            <li key={a.id} data-testid={`cutout-${a.id}`} style={{ ...softPanelStyle, display: 'flex', alignItems: 'center', gap: 8 }}>
              <img src={imageAssetUrl(a)} alt="" style={{ width: 40, height: 40, objectFit: 'contain', borderRadius: 6, border: `1px solid ${C.border}`, background: checkerboard }} />
              <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: 12, color: C.text }}>{a.name}</span>
              <span style={badgeStyle('green')}>Cutout</span>
              <button
                type="button"
                data-testid={`add-cutout-${a.id}`}
                aria-label={`Add ${a.name} to the video`}
                title="Adds it to the video as its own picture you can drag, resize and turn"
                disabled={full}
                onClick={() => addImageLayer(imageAssetUrl(a))}
                style={{ ...secondaryButtonStyle, minHeight: 26, fontSize: 10, padding: '0 8px' }}
              >
                Add to video
              </button>
            </li>
          ))}
        </ul>
      )}
      {addedImages.length > 0 && (
        <div data-testid="added-images">
          <p style={{ ...hintStyle, margin: '0 0 6px' }}>
            Pictures on your video. Drag one on the video to move it, drag a corner to resize it, or use the handle to turn it.
          </p>
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 6 }}>
            {addedImages.map((layer) => (
              <li key={layer.id} data-testid={`added-image-${layer.id}`} style={{ ...softPanelStyle, display: 'flex', alignItems: 'center', gap: 8 }}>
                <img src={layer.imageUrl} alt="" style={{ width: 34, height: 34, objectFit: 'contain', borderRadius: 6, border: `1px solid ${C.border}`, background: checkerboard }} />
                <span style={{ flex: 1, fontSize: 12, color: C.text }}>Picture {layer.id.slice('image-'.length)}</span>
                <button
                  type="button"
                  data-testid={`remove-added-${layer.id}`}
                  aria-label={`Remove picture ${layer.id.slice('image-'.length)} from the video`}
                  onClick={() => removeImageLayer(layer.id)}
                  style={{ ...secondaryButtonStyle, minHeight: 26, fontSize: 10, padding: '0 8px' }}
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {addedImageError ? <p role="alert" data-testid="added-image-error" style={{ ...hintStyle, color: C.danger, margin: '8px 0 0' }}>{addedImageError}</p> : null}
    </div>
  )
}
