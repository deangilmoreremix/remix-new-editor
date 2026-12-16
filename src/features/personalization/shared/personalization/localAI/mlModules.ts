/**
 * The only file that knows where this app keeps its on-device ML code. `engine.ts` is identical in both apps and loads
 * everything through these five functions. (OpenHiggsBolt has its own copy of this file that points at `./ml/*`.)
 */
type AnyModule = Record<string, any>

// @ts-ignore -- untyped JS module
export const loadClient = (): Promise<AnyModule> => import('../../../../../lib/editor/ml/mlClient.js')
// @ts-ignore -- untyped JS module
export const loadRegistry = (): Promise<AnyModule> => import('../../../../../lib/editor/ml/modelRegistry.js')
// @ts-ignore -- untyped JS module
export const loadFrames = (): Promise<AnyModule> => import('../../../../../lib/editor/ml/frameGrab.js')
// @ts-ignore -- untyped JS module
export const loadUpscale = (): Promise<AnyModule> => import('../../../../../lib/editor/ml/localAI.js')
// @ts-ignore -- untyped JS module
export const loadTranscribe = (): Promise<AnyModule> => import('../../../../../lib/editor/remotion/transcribe.js')
