import { M2M100_SIZE_MB, OPUS_PAIRS, OPUS_SIZE_MB, modelCached, opusModelId, statusFromProgress, type TranslationProvider } from './TranslationProviderRegistry'

interface BrowserTranslator { translate: (t: string) => Promise<string> }
interface BrowserTranslatorApi {
  availability: (p: { sourceLanguage: string; targetLanguage: string }) => Promise<string>
  create: (p: { sourceLanguage: string; targetLanguage: string }) => Promise<BrowserTranslator>
}
const browserApi = (): BrowserTranslatorApi | undefined => (globalThis as { Translator?: BrowserTranslatorApi }).Translator

export const browserProvider: TranslationProvider = {
  id: 'browser',
  label: "This browser's own translator",
  sizeMB: () => 0,
  memoryMB: 0,
  async availability(from, to) {
    const T = browserApi()
    if (!T?.availability) return 'unavailable'
    // only a pair the browser already has: this app never starts a browser download on its own
    return (await T.availability({ sourceLanguage: from, targetLanguage: to })) === 'available' ? 'ready' : 'unavailable'
  },
  async translate(texts, from, to, { onStatus }) {
    const T = browserApi()!
    onStatus?.({ stage: 'initializing', provider: 'browser' })
    const t = await T.create({ sourceLanguage: from, targetLanguage: to })
    onStatus?.({ stage: 'translating', provider: 'browser' })
    const out: string[] = []
    for (const text of texts) out.push(await t.translate(text))
    return out
  },
}

export const opusProvider: TranslationProvider = {
  id: 'opus-mt',
  label: 'OPUS-MT (small, one language pair)',
  sizeMB: () => OPUS_SIZE_MB,
  memoryMB: 400,
  async availability(from, to) {
    if (!OPUS_PAIRS.has(`${from}-${to}`)) return 'unavailable'
    return (await modelCached(opusModelId(from, to))) ? 'ready' : 'downloadable'
  },
  async translate(texts, from, to, { signal, onStatus }) {
    const { translateTextsPair } = await import('../engine')
    return translateTextsPair(texts, from, to, { signal, onProgress: statusFromProgress('opus-mt', OPUS_SIZE_MB, onStatus) })
  },
}

export const m2mProvider: TranslationProvider = {
  id: 'm2m100',
  label: 'M2M100 (large, many languages)',
  sizeMB: () => M2M100_SIZE_MB,
  memoryMB: 1500,
  async availability() {
    return (await modelCached('Xenova/m2m100_418M')) ? 'ready' : 'downloadable'
  },
  async translate(texts, from, to, { signal, onStatus }) {
    const { translateTexts } = await import('../engine')
    return translateTexts(texts, from, to, { signal, onProgress: statusFromProgress('m2m100', M2M100_SIZE_MB, onStatus) })
  },
}

/** Every provider the app can use, free and on this device. */
export const TRANSLATION_PROVIDERS: readonly TranslationProvider[] = [browserProvider, opusProvider, m2mProvider]
