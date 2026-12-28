/**
 * Desktop (1440) and mobile (390) capture for the site audit, behind the same SSRF guard as Motion Studio capture
 * (withGuardedContext: allow-list proxy, pinned resolver, per-request interceptor). Besides the pictures it returns what the
 * page measured about itself (domProbe rectangles) and an axe-core run on the rendered DOM, so the client can draw
 * annotation boxes on a canvas and the accessibility plan can include colour contrast, which needs a real browser.
 */
import { createSsrfGuard, withGuardedContext, type BrowserSsrfGuard } from '../../_personalization/src/server/browserDiscovery'
import { domProbe } from '../../../../src/lib/bizintel/audit/domProbe.js'
import { axeSource, slimViolation } from '../../../../src/lib/bizintel/audit/a11yRun.js'
import { AUDIT_USER_AGENT } from './guardedFetcher'

export const SHOT_VIEWPORTS = { desktop: { width: 1440, height: 900 }, mobile: { width: 390, height: 844 } } as const
const MAX_SHOT_HEIGHT = 2600
const NAV_TIMEOUT_MS = 9_000

export interface ProbeResult {
  viewport: { w: number; h: number }
  docHeight: number
  noAlt: Rect[]
  tapTargets: Rect[]
  contrast: Rect[]
  ctaInFirstScreen: boolean
  ctaRects: Rect[]
  firstScreen: { x: number; y: number; w: number; h: number }
}
interface Rect { x: number; y: number; w: number; h: number; label?: string; ratio?: number; need?: number }
export interface ShotResult {
  width: number
  height: number
  /** data URL (JPEG) of the captured page, top MAX_SHOT_HEIGHT px */
  image: string
  probe: ProbeResult
  axeViolations?: ReturnType<typeof slimViolation>[]
  contrast?: Rect[]
  tapTargets?: Rect[]
}
export interface AuditShots { desktop?: ShotResult; mobile?: ShotResult; note: string }

export async function captureAuditShots(rawUrl: string, options: { guard?: BrowserSsrfGuard; deadlineMs?: number } = {}): Promise<AuditShots> {
  const guard = options.guard ?? createSsrfGuard()
  const baseTarget = await guard.validateNavigationTarget(rawUrl)
  const started = Date.now()
  const deadlineMs = options.deadlineMs ?? 18_000
  const left = () => deadlineMs - (Date.now() - started)
  return withGuardedContext(
    { guard, baseTarget, contextOptions: { userAgent: AUDIT_USER_AGENT, viewport: { ...SHOT_VIEWPORTS.desktop }, deviceScaleFactor: 1 }, blockedResourceTypes: ['media'] },
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    async (context: any) => {
      const page = await context.newPage()
      const out: AuditShots = { note: '' }
      await page.goto(baseTarget.url, { waitUntil: 'domcontentloaded', timeout: Math.min(NAV_TIMEOUT_MS, Math.max(2_000, left() - 6_000)) }).catch((e: unknown) => {
        if (!(e instanceof Error && /Timeout/i.test(e.message) && page.url() && page.url() !== 'about:blank')) throw e
      })
      await page.waitForLoadState('networkidle', { timeout: 1_500 }).catch(() => undefined)
      const take = async (name: 'desktop' | 'mobile', withAxe: boolean): Promise<ShotResult> => {
        const vp = SHOT_VIEWPORTS[name]
        await page.setViewportSize({ ...vp })
        await new Promise((r) => setTimeout(r, 400))
        const probe: ProbeResult = await page.evaluate(domProbe, name === 'mobile' ? { minTap: 44 } : { minTap: 24 })
        const height = Math.max(vp.height, Math.min(MAX_SHOT_HEIGHT, probe.docHeight || vp.height))
        const buf: Buffer = await page.screenshot({ type: 'jpeg', quality: 72, fullPage: true, clip: { x: 0, y: 0, width: vp.width, height }, timeout: 12_000 })
        const result: ShotResult = { width: vp.width, height, image: `data:image/jpeg;base64,${buf.toString('base64')}`, probe, contrast: probe.contrast, tapTargets: probe.tapTargets }
        if (withAxe && left() > 3_000) {
          try {
            await page.evaluate(axeSource())
            const r = await page.evaluate(async () => (await (window as unknown as { axe: { run: (c: Document, o: object) => Promise<{ violations: unknown[] }> } }).axe.run(document, { resultTypes: ['violations'] })).violations)
            result.axeViolations = (r as Parameters<typeof slimViolation>[0][]).map(slimViolation)
          } catch { /* axe is a bonus; the pictures still count */ }
        }
        return result
      }
      out.desktop = await take('desktop', true)
      if (left() > 4_000) out.mobile = await take('mobile', false)
      else out.note = 'Mobile capture skipped: time budget reached.'
      return out
    },
  )
}
