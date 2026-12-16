/**
 * Registry counts for FINAL_IMPLEMENTATION_REPORT.md, computed from the live registries (nothing typed by hand).
 * `docs/remotion-upgrade/registry-counts.json` must match; refresh it with:  WRITE_REGISTRY_COUNTS=1 npx vitest run <this file>
 */
import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import '../../templates/index'
import { listRemotionDesignTemplates } from '../../templates/registry'
import { ALL_CAPTION_PRESETS, CAPTION_PRESETS, CAPITE_PRESETS } from '../captions'
import { PREVIEW_ANIMATIONS, PREVIEW_LAYOUTS, PREVIEW_FONTS } from '../presets'
import { listVariables } from '../../registry/variableRegistry'

const count = <T,>(list: T[], key: (t: T) => string) => list.reduce<Record<string, number>>((m, t) => ((m[key(t)] = (m[key(t)] || 0) + 1), m), {})

function compute() {
  const designs = listRemotionDesignTemplates()
  const ids = designs.map((d) => d.id)
  return {
    designs: {
      total: designs.length,
      uniqueIds: new Set(ids).size,
      byCategory: count(designs, (d) => d.category),
      previewCompatible: designs.filter((d) => d.previewCompatible !== false).length,
      browserExportDeclared: designs.filter((d) => d.capabilities?.browserExport === true).length,
      browserExportNotDeclared: designs.filter((d) => d.capabilities?.browserExport !== true).length,
    },
    // "scenes" = full-scene designs; "transitions" = transition designs; "headlines" = animated-headline designs (all counted from category)
    scenes: designs.filter((d) => d.category === 'full-scene').length,
    transitions: designs.filter((d) => d.category === 'transition').length,
    headlines: designs.filter((d) => d.category === 'animated-headline').length,
    captionLooks: { total: ALL_CAPTION_PRESETS.length, brandStyles: CAPTION_PRESETS.length, capite: CAPITE_PRESETS.length },
    layerAnimations: PREVIEW_ANIMATIONS.length,
    layouts: PREVIEW_LAYOUTS.length,
    fonts: PREVIEW_FONTS.length,
    personalizationTokens: listVariables().length,
  }
}

describe('registry counts', () => {
  const file = path.resolve(__dirname, '../../../../../../../docs/remotion-upgrade/registry-counts.json')
  it('are consistent and match docs/remotion-upgrade/registry-counts.json', () => {
    const now = compute()
    expect(now.designs.total).toBe(now.designs.uniqueIds)
    expect(now.captionLooks.total).toBe(now.captionLooks.brandStyles + now.captionLooks.capite)
    if (process.env.WRITE_REGISTRY_COUNTS) fs.writeFileSync(file, JSON.stringify(now, null, 1) + '\n')
    else expect(JSON.parse(fs.readFileSync(file, 'utf8'))).toEqual(now)
  })
})
