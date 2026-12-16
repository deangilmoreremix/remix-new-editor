import { LocalImageClassifier, transformersImageLoader, IMAGE_PROMPTS, IMAGE_MODEL, suggestCategoryChanges } from '../../src/features/personalization/shared/personalization/localAI/vision/LocalImageClassifier'
;(window as any).runClassifier = async (assets: any[]) => {
  const progress: string[] = []
  const clf = new LocalImageClassifier(transformersImageLoader, async () => true)
  const t0 = performance.now()
  const res = await clf.classify(assets, { onProgress: (m: string) => { if (progress[progress.length - 1] !== m) progress.push(m) } })
  ;(window as any).__done = { res, ms: performance.now() - t0, progress, model: IMAGE_MODEL, prompts: IMAGE_PROMPTS.length, suggestions: suggestCategoryChanges(assets, res.guesses) }
}
