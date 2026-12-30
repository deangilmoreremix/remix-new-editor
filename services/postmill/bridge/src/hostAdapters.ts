/**
 * The ONLY per-repo file of the bridge: binds the runner to this repo's real personalization engine.
 * remix-new-editor and OpenHiggsBolt carry identical copies of every other bridge file; only the import prefix below differs.
 *
 *   renderer      exportPersonalizedVideo   (webExport.ts: one in-browser render at a time)
 *   queue         createBulkRenderQueue     (bulkRenderQueue.ts: sequential, busy-aware, cancel / retry-failed)
 *   rows -> video buildFactoryProjects      (bulkVideoFactory.ts: validates rows, dedupes, clones the immutable master)
 *   aspect        settingsForAspect         (exportAllAspects.ts)
 *   storage       uploadPersonalizationAsset (assetUploadService.ts, durable https URL). The BYOK key is read from the host
 *                 via `getApiKey` and used only for the upload; it never enters a bridge message.
 *
 * Paid generation (Hybrid / Full) is bound only when the caller passes `generate` (the ledger-backed hook from
 * bulkGeneration.ts `createBulkGenerate`). Without it the host advertises those modes as unavailable and refuses them.
 */
import { createBulkRenderQueue } from '../../../../src/features/personalization/shared/personalization/bulkRenderQueue';
import { buildFactoryProjects, type FieldTarget } from '../../../../src/features/personalization/shared/personalization/bulkVideoFactory';
import { exportPersonalizedVideo } from '../../../../src/features/personalization/shared/personalization/webExport';
import { settingsForAspect } from '../../../../src/features/personalization/shared/personalization/exportAllAspects';
import { uploadPersonalizationAsset } from '../../../../src/features/personalization/shared/personalization/assetUploadService';
import type { PreviewInputProps } from '../../../../src/features/personalization/shared/personalization/preview/types';
import type { BridgeAppId, VideoFieldTarget } from './protocol';
import { createRenderBridgeHost, type HostRuntime, type RenderBridgeHost } from './runner';
import { createHostVerifier, type HostVerifierConfig } from './verifier';

// Compile-time proof that the bridge's field list is exactly the factory's FieldTarget (no drift in either direction).
type SameTargets = [VideoFieldTarget] extends [FieldTarget] ? ([FieldTarget] extends [VideoFieldTarget] ? true : never) : never;
export const FIELD_TARGETS_IN_STEP: SameTargets = true;

export interface HostBridgeOptions {
  verifier: HostVerifierConfig;
  /** Calls the host backend, which holds the Ed25519 private key and returns a short-lived scoped token. */
  issueToken: HostRuntime<PreviewInputProps>['issueToken'];
  masters: Array<{ id: string; label: string }>;
  resolveMaster(masterId: string, appId: BridgeAppId): Promise<PreviewInputProps | null>;
  /** The signed-in person's own key for the host's storage upload. Omit to hand results back as blob URLs. */
  getApiKey?: () => string | null;
  workspaceId?: string;
  /**
   * AG-01: reads the customer's connected MuAPI accounts with the customer's own key (the host composition root,
   * src/lib/postmill/postmillHost.ts `discoverChannels`) and answers Postmill's `channels.request`. Omit and the host answers
   * `channels-unavailable`. Only ids, platforms and names are returned; the key never enters a bridge message.
   */
  discoverChannels?: HostRuntime<PreviewInputProps>['discoverChannels'];
  /**
   * PUB-02: shows the native Publish Now approval dialog for ONE post and returns the host-signed approval (see runner.ts
   * `requestNativePublish`). Omit and the host answers `publish-unavailable`.
   */
  requestNativePublish?: HostRuntime<PreviewInputProps>['requestNativePublish'];
  /**
   * PORT-FIX-02 phase 2c: shows the native ACTION approval dialog (remote delete of ONE published post) and returns the host-signed
   * action approval (see runner.ts `requestNativeAction`). Omit and the host answers `action-unavailable`.
   */
  requestNativeAction?: HostRuntime<PreviewInputProps>['requestNativeAction'];
  /**
   * Hybrid / Full: the ledger-backed generation hook (`createBulkGenerate`, bulkGeneration.ts). Omit and the modes are not offered.
   * It runs only for a batch whose verified token carries the `generate` scope and a spend authorization.
   */
  generate?: HostRuntime<PreviewInputProps>['generate'];
  /**
   * One editable SmartVideo project per row through the host's existing saved-project store (shared/personalization/bulkProjects.ts).
   * Omit and the host reports no projects (the dialog then shows only videos, as before).
   */
  saveProjects?: HostRuntime<PreviewInputProps>['saveProjects'];
  onEvent?: HostRuntime<PreviewInputProps>['onEvent'];
}

export function createHostBridge(o: HostBridgeOptions): RenderBridgeHost {
  const runtime: HostRuntime<PreviewInputProps> = {
    verifier: createHostVerifier(o.verifier),
    issueToken: o.issueToken,
    masters: o.masters,
    resolveMaster: o.resolveMaster,
    buildProjects: (masterId, master, rows, map) => buildFactoryProjects(masterId, master, rows, map),
    reshapeAspect: (inputProps, aspect) => ({ ...inputProps, settings: settingsForAspect(inputProps.settings, aspect) }),
    createQueue: ({ render, onChange, ...rest }) => createBulkRenderQueue({ render, onChange, ...rest }),
    exportVideo: ({ inputProps, signal, onProgress }) => exportPersonalizedVideo({ inputProps, signal, onProgress }),
    upload: o.getApiKey
      ? async (blob, meta) => {
        // uploadPersonalizationAsset accepts an empty key (the app calls it that way elsewhere); a customer with no MuAPI key saved must still get durable https URLs.
        const apiKey = o.getApiKey?.() ?? '';
        const file = new File([blob], `${meta.batchId}-row${meta.rowIndex + 1}-${meta.aspect.replace(':', 'x')}.${meta.extension}`, { type: meta.mimeType });
        const { url } = await uploadPersonalizationAsset(apiKey, { file, workspaceId: o.workspaceId });
        return { url };
      }
      : undefined,
    createObjectUrl: (blob) => URL.createObjectURL(blob),
    revokeObjectUrl: (url) => URL.revokeObjectURL(url),
    postTo: (source, message, origin) => (source as Window).postMessage(message, origin),
    discoverChannels: o.discoverChannels,
    requestNativePublish: o.requestNativePublish,
    requestNativeAction: o.requestNativeAction,
    generate: o.generate,
    saveProjects: o.saveProjects,
    onEvent: o.onEvent,
  };
  return createRenderBridgeHost(runtime);
}

/** Start listening on the host window. Returns a function that detaches and releases blob URLs. */
export function startHostBridge(o: HostBridgeOptions, win: Window = window): () => void {
  const host = createHostBridge(o);
  const detach = host.attach(win);
  return () => { detach(); host.dispose(); };
}
