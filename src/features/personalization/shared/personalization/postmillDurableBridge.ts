/**
 * Production starter for the DURABLE host bridge: the same options as `startHostBridge` (services/postmill/bridge/src/hostAdapters.ts),
 * but batches go through `createPostmillHostEngine`, so every batch and finished MP4 is also kept in the browser's batch store
 * (IndexedDB) and a reloaded page can resume a batch (`reattach`). Uploads use the same storage uploader as hostAdapters
 * (`uploadPersonalizationAsset`), loaded lazily so the engine can be imported without the app's upload stack.
 *
 * Opt-in: `PostmillBulkBridgeHost` uses it only when given `durable`. The default path is unchanged.
 */
import type { HostBridgeOptions } from '../../../../../services/postmill/bridge/src/hostAdapters'
import type { BridgeAppId } from '../../../../../services/postmill/bridge/src/protocol'
import type { ReplyTarget } from '../../../../../services/postmill/bridge/src/runner'
import { createDefaultBatchStore, type BatchStore } from './bulkBatchStore'
import { createPostmillHostEngine, type PostmillHostEngine } from './postmillHostEngine'

export interface DurableBridgeOptions {
  store?: BatchStore
  /**
   * Where to keep reporting after a reload: the window of the still-open Postmill dialog, or `{ source: null, origin }` to resume without a
   * dialog (the batch panel shows it), or null to skip that batch. Omit to never resume.
   */
  reattach?: (meta: { batchId: string; appId: BridgeAppId; origin: string }) => ReplyTarget | null
}

/** The function that detaches the bridge, plus the engine behind it (the batch panel's controls). */
export type DurableBridgeHandle = (() => void) & { engine: PostmillHostEngine }

export function startDurableHostBridge(o: HostBridgeOptions, durable: DurableBridgeOptions = {}, win: Window = window): DurableBridgeHandle {
  const engine = createPostmillHostEngine({
    verifier: o.verifier,
    issueToken: o.issueToken,
    masters: o.masters,
    resolveMaster: o.resolveMaster,
    store: durable.store ?? createDefaultBatchStore(),
    onEvent: o.onEvent,
    discoverChannels: o.discoverChannels,
    requestNativePublish: o.requestNativePublish,
    requestNativeAction: o.requestNativeAction, // PORT-FIX-02 phase 2c: answers `action.request`
    generate: o.generate,
    saveProjects: o.saveProjects,
    upload: async (blob, meta) => {
      const { uploadPersonalizationAsset } = await import('./assetUploadService')
      // An empty key is accepted by the uploader (a customer with no MuAPI key still gets durable https URLs), as in hostAdapters.
      const apiKey = o.getApiKey?.() ?? ''
      const file = new File([blob], `${meta.batchId}-row${meta.rowIndex + 1}-${meta.aspect.replace(':', 'x')}.${meta.extension}`, { type: meta.mimeType })
      const { url } = await uploadPersonalizationAsset(apiKey, { file, workspaceId: o.workspaceId })
      return { url }
    },
  })
  const detach = engine.attach(win)
  if (durable.reattach) void engine.resumeUnfinished({ reattach: durable.reattach }).catch(() => {})
  return Object.assign(() => { detach(); engine.dispose() }, { engine })
}
