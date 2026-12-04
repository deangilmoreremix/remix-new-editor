/**
 * The viewing changes a person chose to INCLUDE in their download. The player publishes them here only while its
 * "Include my changes in the download" switch is on; the download code reads them. Empty by default, so a download is
 * exactly the project's design unless the person said otherwise.
 */
import { sanitizeViewerOverrideForExport, type ViewerOverride } from './viewerOverride'

let included: ViewerOverride | null = null

export function setIncludedViewerOverride(override: ViewerOverride | null | undefined): void {
  included = override ? sanitizeViewerOverrideForExport(override) ?? null : null
}

export function getIncludedViewerOverride(): ViewerOverride | null {
  return included
}

/** Props + flag for an export: the opt-in changes are added only when there are some. */
export function withIncludedViewerAdjustments<T extends object>(props: T): { props: T; apply: boolean } {
  return included ? { props: { ...props, viewerOverride: included }, apply: true } : { props, apply: false }
}
