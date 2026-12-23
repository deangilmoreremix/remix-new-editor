/**
 * Which library animations have been checked in a real downloaded video (same idea as `lottieCompat`).
 *
 * `src/data/libraryAnimationVerification.json` is written by `docs/remotion-upgrade/harness/libverify-merge.mjs` from the sweep that
 * exports every item through the production export path and compares the decoded MP4 frame with the live preview frame at three times
 * (`docs/remotion-upgrade/LIBRARY_ANIMATION_VERIFICATION.md`). An id that is not in the list was NOT checked, and the panel must not
 * call it export-compatible.
 */
import verification from '../../../../../data/libraryAnimationVerification.json'

export type LibraryCompatStatus = 'verified' | 'weak' | 'fail' | 'unchecked'
export interface LibraryCompat {
  status: LibraryCompatStatus
  /** True only when the item was exported and matched the preview. */
  verified: boolean
  /** Plain-language reason for `weak` / `fail`. */
  note?: string
}

interface VerificationFile {
  verified: string[]
  weak: Record<string, string>
  fail: Record<string, string>
}
const DATA = verification as unknown as VerificationFile
const VERIFIED = new Set(DATA.verified)

export function libraryCompat(blockId: string): LibraryCompat {
  if (Object.prototype.hasOwnProperty.call(DATA.fail, blockId)) return { status: 'fail', verified: false, note: DATA.fail[blockId] }
  if (Object.prototype.hasOwnProperty.call(DATA.weak, blockId)) return { status: 'weak', verified: false, note: DATA.weak[blockId] }
  if (VERIFIED.has(blockId)) return { status: 'verified', verified: true }
  return { status: 'unchecked', verified: false }
}

/** One line for the customer. Empty for a verified item. */
export function libraryCompatText(c: LibraryCompat): string {
  if (c.status === 'verified') return ''
  if (c.status === 'fail') return `Cannot be added: ${c.note ?? 'it did not render in a downloaded video.'}`
  if (c.status === 'weak') return `Check the downloaded video: ${c.note ?? 'it may look different once exported.'}`
  return 'Not checked in a downloaded video. It may look different once exported.'
}
