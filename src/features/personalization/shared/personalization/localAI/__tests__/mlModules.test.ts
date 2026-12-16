import { describe, expect, it } from 'vitest'
import { loadClient, loadFrames, loadRegistry, loadTranscribe, loadUpscale } from '../mlModules'
import { modelInfo } from '../engine'

// The adapter is the only place that knows where this app keeps its on-device ML code. A wrong path here would only show up
// when a customer pressed Sharpen, so this proves every loader finds the module and the function the engine calls on it.
describe('mlModules adapter', () => {
  it('resolves each ML module and the functions the engine calls', async () => {
    const [client, registry, frames, upscale, transcribe] = await Promise.all([loadClient(), loadRegistry(), loadFrames(), loadUpscale(), loadTranscribe()])
    for (const fn of ['runLocalTask', 'preloadModel', 'isModelCached', 'terminateLocalAI']) expect(typeof client[fn], `mlClient.${fn}`).toBe('function')
    expect(registry.LOCAL_MODELS).toBeTypeOf('object')
    for (const fn of ['grabFrame', 'canvasImageData']) expect(typeof frames[fn], `frameGrab.${fn}`).toBe('function')
    expect(typeof upscale.upscaleImage).toBe('function')
    expect(typeof transcribe.transcribeInBrowser).toBe('function')
  })

  it('describes the models the engine offers from the registry, with a download size and licence', async () => {
    for (const key of ['detr', 'upscale', 'translate'] as const) {
      const info = await modelInfo(key)
      expect(info.key).toBe(key)
      expect(info.sizeMB).toBeGreaterThan(0)
      expect(info.license.length).toBeGreaterThan(0)
    }
  })

  it('refuses a model that is not in the registry instead of guessing', async () => {
    await expect(modelInfo('nope' as never)).rejects.toThrow(/Unknown local model/)
  })
})
