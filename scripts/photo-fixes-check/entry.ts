import { applyPhotoFix } from '../../src/features/personalization/shared/personalization/preview/photoFixesCanvas'
import { measureText } from '@remotion/layout-utils'
import { measureWrappedText } from '../../src/features/personalization/shared/personalization/preview/placement/measuredText'
;(window as unknown as { pf: unknown }).pf = { applyPhotoFix, measureText, measureWrappedText }
