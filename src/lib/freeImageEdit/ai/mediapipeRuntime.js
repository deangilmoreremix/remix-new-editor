/**
 * MediaPipe Tasks Vision runtime (Apache-2.0), loaded on demand. The WASM
 * engine is bundled from node_modules by Vite (same `?url` pattern as the LaMa
 * worker), so it always matches the installed @mediapipe/tasks-vision version
 * and nothing is fetched from a third-party host.
 */
import wasmLoaderUrl from '../../../../node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_internal.js?url';
import wasmBinaryUrl from '../../../../node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_internal.wasm?url';

let visionPromise = null;

/** @returns {Promise<{ vision: typeof import('@mediapipe/tasks-vision'), fileset: { wasmLoaderPath: string, wasmBinaryPath: string } }>} */
export function loadMediaPipe() {
  if (!visionPromise) {
    visionPromise = import('@mediapipe/tasks-vision').then((vision) => ({
      vision,
      fileset: {
        wasmLoaderPath: new URL(wasmLoaderUrl, self.location.href).href,
        wasmBinaryPath: new URL(wasmBinaryUrl, self.location.href).href,
      },
    }));
    visionPromise.catch(() => { visionPromise = null; });
  }
  return visionPromise;
}
