import type { CSSProperties } from 'react'
import { hintStyle, inputStyle } from './tokens'

export { hintStyle }
export const selectStyleSafe: CSSProperties = { ...inputStyle, minHeight: 26, width: 'auto', fontSize: 11 }
