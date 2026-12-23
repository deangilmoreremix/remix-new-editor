/**
 * Plain-language browser compatibility messages for the in-page export (no server rendering is ever used as a silent fallback).
 *
 * `@remotion/web-renderer`'s `canRenderMediaOnWeb` reports environment problems as issue types (`webgl-unsupported`,
 * `webcodecs-unavailable`, ...). Its own message strings ("WebGL is not supported. 3D CSS transforms will fail.") describe the renderer, not
 * what the person can do, so this turns them into one sentence that names the browser and what to try. Pure: no DOM access except an
 * optional user-agent string the caller passes in, so it is unit-testable.
 */

export type BrowserFamily = 'chrome' | 'edge' | 'firefox' | 'safari' | 'other'

export interface BrowserInfo {
  family: BrowserFamily
  /** Human name for messages, e.g. "Safari". */
  name: string
  /** True for WebKit-based browsers other than Chrome/Edge (Safari, WebKitGTK, every iOS browser). */
  webkit: boolean
}

/** Classify a user-agent string. Edge and Chrome both say "Safari" in their UA, so they are checked first. */
export function detectBrowser(ua: string | null | undefined): BrowserInfo {
  const s = typeof ua === 'string' ? ua : ''
  if (/\bEdg(?:e|A|iOS)?\//.test(s)) return { family: 'edge', name: 'Edge', webkit: false }
  if (/\bFxiOS\//.test(s)) return { family: 'safari', name: 'Firefox on iOS (Safari engine)', webkit: true }
  if (/\bCriOS\//.test(s)) return { family: 'safari', name: 'Chrome on iOS (Safari engine)', webkit: true }
  if (/\b(?:Chrome|Chromium|HeadlessChrome)\//.test(s)) return { family: 'chrome', name: 'Chrome', webkit: false }
  if (/\bFirefox\//.test(s)) return { family: 'firefox', name: 'Firefox', webkit: false }
  if (/\bSafari\//.test(s) && /\bAppleWebKit\//.test(s)) return { family: 'safari', name: 'Safari', webkit: true }
  return { family: 'other', name: 'This browser', webkit: false }
}

/** Issue types `canRenderMediaOnWeb` can report that mean "this browser/session cannot export in the page at all". */
export const ENVIRONMENT_ISSUE_TYPES = ['webcodecs-unavailable', 'webgl-unsupported'] as const

export function hasEnvironmentIssue(issues: readonly { type: string }[]): boolean {
  return issues.some((i) => (ENVIRONMENT_ISSUE_TYPES as readonly string[]).includes(i.type))
}

const OTHERS: Record<BrowserFamily, string> = {
  chrome: 'a recent Edge or Firefox',
  edge: 'a recent Chrome or Firefox',
  firefox: 'a recent Chrome or Edge',
  safari: 'a recent Chrome or Edge on a computer',
  other: 'a recent Chrome or Edge',
}

/**
 * One message for the environment problems found, or null when there are none. It always says the render is NOT started and that nothing
 * is sent to a server instead.
 */
export function describeEnvironmentIssues(issues: readonly { type: string }[], browser: BrowserInfo): string | null {
  const types = new Set(issues.map((i) => i.type))
  const tail = `The video is not rendered on a server instead. Try ${OTHERS[browser.family]}${browser.family === 'safari' ? ' (or update Safari)' : ''}, or open this project there.`
  if (types.has('webcodecs-unavailable')) {
    return `${browser.name} does not offer the WebCodecs video encoder this export needs (it is missing or switched off in this browser). ${tail}`
  }
  if (types.has('webgl-unsupported')) {
    const why = browser.webkit
      ? 'WebGL on an OffscreenCanvas is not available here (an older Safari, a WebKitGTK build, Lockdown Mode or a disabled setting)'
      : browser.family === 'firefox'
        ? 'WebGL is not available here (hardware acceleration is off, the graphics driver is blocklisted, or Firefox runs without a GPU or software GL)'
        : 'WebGL is not available here (hardware acceleration is off or the graphics driver is blocked)'
    return `${browser.name} cannot export video in the page: ${why}, and the export draws 3D transforms with it. ${tail}`
  }
  return null
}

/** The browser's own user-agent, or an empty string outside a browser. */
export function currentUserAgent(): string {
  return typeof navigator !== 'undefined' && typeof navigator.userAgent === 'string' ? navigator.userAgent : ''
}
