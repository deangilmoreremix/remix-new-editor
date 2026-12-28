import { describe, expect, it } from 'vitest'
import { applyConvertedImages, isSvgImageUrl, rasterizeSvgImages } from '../webExport'
import { createDefaultPreviewSettings } from '../preview/presets'
import type { PreviewInputProps } from '../preview/types'

describe('SVG images in the browser export', () => {
  it('recognises SVG files and data URLs only', () => {
    expect(isSvgImageUrl('/media/logo.svg')).toBe(true)
    expect(isSvgImageUrl('https://cdn.example.com/logo.SVG?v=2')).toBe(true)
    expect(isSvgImageUrl('data:image/svg+xml;utf8,<svg/>')).toBe(true)
    expect(isSvgImageUrl('/media/logo.png')).toBe(false)
    expect(isSvgImageUrl('https://cdn.example.com/svg-logo.png')).toBe(false)
    expect(isSvgImageUrl(null)).toBe(false)
  })

  it('returns the very same props when there is no SVG to convert', async () => {
    const inputProps: PreviewInputProps = {
      videoUrl: '/media/demo.mp4',
      posterUrl: null,
      isImageSource: false,
      audioUrl: null,
      settings: createDefaultPreviewSettings(),
      brand: {
        businessName: 'Acme', headline: '', offer: '', cta: '', phone: '', website: '',
        logoUrl: '/media/logo.png', productUrl: null, serviceUrl: null,
      },
    }
    expect(await rasterizeSvgImages(inputProps)).toBe(inputProps)
  })

  it('carries what is known about an SVG (aspect, transparency) over to its PNG copy, so the export styles it like the preview', () => {
    const svg = 'data:image/svg+xml;utf8,<svg/>'
    const png = 'data:image/png;base64,AAAA'
    const inputProps: PreviewInputProps = {
      videoUrl: null, posterUrl: null, isImageSource: false, audioUrl: null,
      settings: { ...createDefaultPreviewSettings(), imageHints: { [svg]: { aspect: 8, hasTransparency: true } } },
      brand: { businessName: 'Acme', headline: '', offer: '', cta: '', phone: '', website: '', logoUrl: svg, productUrl: null, serviceUrl: null },
    }
    const out = applyConvertedImages(inputProps, new Map([[svg, png]]))
    expect(out.brand.logoUrl).toBe(png)
    expect(out.settings.imageHints?.[png]).toEqual({ aspect: 8, hasTransparency: true })
    // the original key stays, and a project without hints is untouched
    expect(out.settings.imageHints?.[svg]).toEqual({ aspect: 8, hasTransparency: true })
    const bare = applyConvertedImages({ ...inputProps, settings: createDefaultPreviewSettings() }, new Map([[svg, png]]))
    expect(bare.settings.imageHints).toBeUndefined()
  })
})
