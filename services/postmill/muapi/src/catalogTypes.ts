export type GenerationOperation = 'text-to-image' | 'image-to-image' | 'text-to-video' | 'image-to-video'

/** How one model entry was derived. None of these is a live verification. */
export type CatalogVerification = 'both' | 'one' | 'conflict'

export interface RawCatalogEntry {
  id: string
  /** Endpoint under /api/v1 when it differs from `id`. */
  ep?: string
  label: string
  op: GenerationOperation
  prov?: string
  prompt: 'required' | 'optional' | 'none'
  img?: { field: string; max?: number; optional?: boolean; lastField?: string; endRequired?: boolean }
  ar?: string[]
  res?: string[]
  dur?: { enum: number[] } | { min: number; max: number; step?: number }
  fixed?: Record<string, string | number | boolean>
  reqId?: boolean
  v: CatalogVerification
}
