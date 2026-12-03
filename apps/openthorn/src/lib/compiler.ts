import * as esbuild from 'esbuild-wasm'

let initPromise: Promise<void> | null = null

/**
 * Initialize esbuild-wasm exactly once.
 * Safe to call multiple times — returns the cached promise after the first call.
 */
export function initCompiler(): Promise<void> {
  if (!initPromise) {
    initPromise = esbuild.initialize({
      worker: false,
      // The wasm must be the exact version of the esbuild-wasm JS package, or esbuild refuses to start
      // ("Host version ... does not match binary version ...") and the live preview stays blank.
      wasmURL: `https://unpkg.com/esbuild-wasm@${esbuild.version}/esbuild.wasm`,
    }).catch((err) => {
      // Don't cache a failed download: let the next call try again (e.g. after a network blip).
      initPromise = null
      throw err
    })
  }
  return initPromise
}
