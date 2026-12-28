/**
 * Draws and encodes a design inside a Web Worker on an OffscreenCanvas, so a bulk run of many thumbnails does not freeze
 * the page. It runs the SAME code as the page (exportProject -> renderProject), only on another surface, so the result is
 * the same picture. The page falls back to drawing itself when this cannot run (see workerRender.ts).
 */
import { exportProject, type ExportOptions } from '../exportImage'
import type { DesignProject } from '../model'
import type { RenderAssets } from '../render'
import { ensureTemplateFontsInWorker } from './templateFonts'

interface Job { id: number; project: DesignProject; assets: RenderAssets; opts: ExportOptions }

const ctx = self as unknown as { onmessage: ((e: MessageEvent<Job>) => void) | null; postMessage: (m: unknown) => void }

ctx.onmessage = async ({ data }) => {
  const { id, project, assets, opts } = data
  try {
    await ensureTemplateFontsInWorker()
    const out = await exportProject(project, assets, opts)
    ctx.postMessage({ id, ok: true, out })
  } catch (err) {
    ctx.postMessage({ id, ok: false, message: err instanceof Error ? err.message : String(err) })
  } finally {
    // the pictures were copied in for this job only: release them
    for (const a of Object.values(assets || {})) { try { (a as { close?: () => void } | undefined)?.close?.() } catch { /* already released */ } }
  }
}
