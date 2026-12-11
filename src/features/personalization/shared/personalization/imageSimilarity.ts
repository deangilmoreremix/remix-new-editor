/**
 * Finding the same photo twice, free and on the device: an exact copy (same bytes, SHA-256) or a look-alike (a "difference
 * hash" of a 9x8 grayscale thumbnail, compared bit by bit). No model, no server, no credits.
 *
 * A look-alike only counts when the two photos have nearly the same shape and neither is a flat color, so a logo is never
 * called a copy of a different logo just because both are mostly white. The first photo in the list is kept as the original;
 * later copies point at it. Nothing is hidden or removed: the grid only says "Same photo as another one".
 */

export interface Fingerprint {
  /** SHA-256 of the image file's bytes, hex. Absent when the bytes could not be read. */
  sha256?: string
  /** 64-bit difference hash, 16 hex digits. Absent for images that cannot be decoded (for example SVG) or are one flat color. */
  dhash?: string
  /** Width divided by height, used so a crop or a different shape is never called a copy. */
  aspect?: number
}

export const HASH_WIDTH = 9
export const HASH_HEIGHT = 8
/** Two hashes this many bits apart or fewer are the same photo (resized, recompressed, lightly color-shifted). 64 bits total. */
export const SIMILAR_MAX_BITS = 5
/** Shapes this close (ratio within 4%) can be the same photo. */
const ASPECT_TOLERANCE = 0.04
/** A thumbnail whose brightest and darkest pixel differ by less than this is a flat color: its hash says nothing. */
const MIN_CONTRAST = 12

/** Difference hash of a 9x8 grayscale thumbnail (72 values, row by row). Returns null for a flat image. */
export function differenceHash(gray: ArrayLike<number>): string | null {
  if (gray.length < HASH_WIDTH * HASH_HEIGHT) return null
  let lo = 255
  let hi = 0
  for (let i = 0; i < HASH_WIDTH * HASH_HEIGHT; i++) { const v = gray[i]; if (v < lo) lo = v; if (v > hi) hi = v }
  if (hi - lo < MIN_CONTRAST) return null
  let hex = ''
  for (let y = 0; y < HASH_HEIGHT; y++) {
    let nibble = 0
    for (let x = 0; x < HASH_WIDTH - 1; x++) {
      const bit = gray[y * HASH_WIDTH + x] > gray[y * HASH_WIDTH + x + 1] ? 1 : 0
      nibble = (nibble << 1) | bit
      if (x % 4 === 3) { hex += nibble.toString(16); nibble = 0 }
    }
  }
  return hex
}

const HEX16 = /^[0-9a-f]{16}$/i
const POP = [0, 1, 1, 2, 1, 2, 2, 3, 1, 2, 2, 3, 2, 3, 3, 4]
/** How many of the 64 bits differ. Infinity when either hash is missing or not 16 hex digits. */
export function hammingDistance(a: string | undefined, b: string | undefined): number {
  if (!a || !b || !HEX16.test(a) || !HEX16.test(b)) return Infinity
  let bits = 0
  for (let i = 0; i < 16; i++) bits += POP[parseInt(a[i], 16) ^ parseInt(b[i], 16)]
  return bits
}

/** Grayscale thumbnail values from RGBA pixels; transparent pixels count as white so a cutout and its original still match. */
export function grayFromRgba(rgba: ArrayLike<number>, pixelCount = HASH_WIDTH * HASH_HEIGHT): number[] {
  const out: number[] = []
  for (let i = 0; i < pixelCount; i++) {
    const a = (rgba[i * 4 + 3] ?? 255) / 255
    const r = rgba[i * 4] * a + 255 * (1 - a)
    const g = rgba[i * 4 + 1] * a + 255 * (1 - a)
    const b = rgba[i * 4 + 2] * a + 255 * (1 - a)
    out.push(0.299 * r + 0.587 * g + 0.114 * b)
  }
  return out
}

export interface SimilarMark { id: string; exact: boolean }

/**
 * For each photo that repeats an earlier one in the list, the earlier photo it repeats. The first of a group is not in the
 * result. Photos without a fingerprint are never marked.
 */
export function findSimilar(items: ReadonlyArray<{ id: string; fp: Fingerprint | undefined }>, maxBits = SIMILAR_MAX_BITS): Map<string, SimilarMark> {
  const out = new Map<string, SimilarMark>()
  const originals: Array<{ id: string; fp: Fingerprint }> = []
  for (const item of items) {
    const fp = item.fp
    if (!fp || (!fp.sha256 && !fp.dhash)) continue
    const exact = fp.sha256 ? originals.find((o) => o.fp.sha256 === fp.sha256) : undefined
    if (exact) { out.set(item.id, { id: exact.id, exact: true }); continue }
    const near = fp.dhash
      ? originals.find((o) => {
          if (!o.fp.dhash || hammingDistance(o.fp.dhash, fp.dhash) > maxBits) return false
          const a = o.fp.aspect
          const b = fp.aspect
          return !a || !b || Math.abs(a - b) / Math.max(a, b) <= ASPECT_TOLERANCE
        })
      : undefined
    if (near) { out.set(item.id, { id: near.id, exact: false }); continue }
    originals.push({ id: item.id, fp })
  }
  return out
}
