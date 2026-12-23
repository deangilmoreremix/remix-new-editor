/**
 * Free AI (on this device): one place to import the shared browser-AI parts and the non-sales tasks.
 * The SmartSales folder is the source of the generic parts and is not modified by this module.
 */
export { assessCompatibility, detectBrowserCapabilities, fmtBytes, type BrowserCaps, type CompatibilityReport, type Device } from '../smartsales/browserAI/capabilities';
export { LLM_MODELS, DEFAULT_MODEL_ID, KOKORO_MODEL, WHISPER_MODEL, KOKORO_VOICE_IDS, buildConsentRequest, grantConsent, consentMatches, ConsentRequiredError, recommendModel, type ConsentGrant, type ConsentRequest, type LlmModelSpec } from '../smartsales/browserAI/modelRegistry';
export { isCached, deleteCached, cachedUrls } from '../smartsales/browserAI/cache';
export { describeModelError } from '../smartsales/browserAI/errors';
export { selectReplyEngine } from '../smartsales/browserAI/fallback';
export { CancelledError } from '../smartsales/browserAI/workerClient';
export * from './tasks';
export * from './engine';
export * from './subtitles';
export { VoiceoverHelper, TranscriptHelper, buildTranscript, decodeToMono16k, previewWithBrowserVoice, ModelUnavailableError, DownloadConsentError, VOICES, type TranscriptResult, type VoiceoverResult } from './media';
