/**
 * Spoken-line batch: for each prospect record, resolve the script's variables and speak it with the local voice. The WAV is stored in IndexedDB
 * under a key (the queue's checkpoint only holds the small metadata), so a reload keeps finished audio.
 */
import type { BatchRecord, Processor } from './BatchPersonalizationQueue'
import type { LocalVoiceEngine, SynthesizeResult } from '../voice/LocalVoiceEngine'
import { validateTemplates } from '../../registry/variableRegistry'
import { encodeWav } from '../../../../../../cinegen/lib/local-ai/wav'

export interface SpeechJobResult { spokenText: string; durationSec: number; audioKey: string; bytes: number }

export interface AudioBlobStore {
  put(key: string, blob: Blob): Promise<void>
  get(key: string): Promise<Blob | undefined>
  clearPrefix(prefix: string): Promise<void>
}

export function memoryBlobStore(): AudioBlobStore {
  const m = new Map<string, Blob>()
  return { async put(k, b) { m.set(k, b) }, async get(k) { return m.get(k) }, async clearPrefix(p) { for (const k of [...m.keys()]) if (k.startsWith(p)) m.delete(k) } }
}

export function idbBlobStore(prefix = 'personalization-batch-audio:'): AudioBlobStore {
  const mem = memoryBlobStore()
  const usable = typeof indexedDB !== 'undefined'
  const kv = () => import('idb-keyval')
  return {
    async put(k, b) { if (!usable) return mem.put(k, b); try { await (await kv()).set(prefix + k, b) } catch { await mem.put(k, b) } },
    async get(k) { if (!usable) return mem.get(k); try { return (await (await kv()).get<Blob>(prefix + k)) ?? (await mem.get(k)) } catch { return mem.get(k) } },
    async clearPrefix(p) { await mem.clearPrefix(p); if (!usable) return; try { const m = await kv(); for (const key of await m.keys()) if (String(key).startsWith(prefix + p)) await m.del(key) } catch { /* ignore */ } },
  }
}

export interface SpeechBatchOptions {
  engine: Pick<LocalVoiceEngine, 'synthesize'>
  blobs: AudioBlobStore
  script: string
  voice?: string
  speed?: number
  /** Namespaces stored audio so two batches never collide. */
  batchId: string
}

/** A job fails (with a clear message, no model call) when the record lacks a variable the script uses; it is never spoken with a literal brace. */
export function speechProcessor(o: SpeechBatchOptions): Processor<SpeechJobResult> {
  return async (record: BatchRecord, ctx) => {
    const issues = validateTemplates([o.script], record.profile).filter((i) => i.severity === 'missing')
    if (issues.length) throw new Error(`Missing ${issues.map((i) => i.key).join(', ')}`)
    ctx.onProgress('Speaking…')
    const r: SynthesizeResult = await o.engine.synthesize({ script: o.script, profile: record.profile, voice: o.voice, speed: o.speed })
    if (ctx.signal.aborted) throw new Error('Cancelled.')
    const blob = encodeWav(r.samples, r.sampleRate)
    const audioKey = `${o.batchId}/${record.id}.wav`
    await o.blobs.put(audioKey, blob)
    return { spokenText: r.spokenText, durationSec: +r.durationSec.toFixed(2), audioKey, bytes: blob.size }
  }
}
