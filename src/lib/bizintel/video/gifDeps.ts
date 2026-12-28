/** Repo-specific wiring for `gifExport.ts`: the existing gifenc encoder and the existing email-GIF quality ladder. */
// @ts-ignore -- plain JS module without type declarations
import { encodeGifBytes } from '../../outreach/gifEncode.js'
import { EMAIL_GIF_MAX_BYTES, degradeSteps } from '../../../features/personalization/components/social-publishing/thumbnail/designer/personalized/gifPlan'
import type { GifDeps } from './gifExport'

export const gifDeps: GifDeps = { encodeGifBytes: encodeGifBytes as GifDeps['encodeGifBytes'], degradeSteps, EMAIL_GIF_MAX_BYTES }
