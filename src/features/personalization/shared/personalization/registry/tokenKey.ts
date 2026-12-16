// @ts-ignore -- untyped JS module (single source of truth for variable keys)
import { canonicalTokenKey as canonical } from '../../../../../components/personalize/tokenSchema.js'

/** Typed re-export so TS modules share the schema's key resolution instead of duplicating it. */
export const canonicalTokenKey = (name: string): string | null => canonical(name)
