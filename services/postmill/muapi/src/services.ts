/**
 * Composition root helper. Production wiring: the real MuAPI transport (direct or proxy wire format of the host's existing
 * client) and the host's real publish orchestrator functions. There is no fake or stub path in this file; tests build their
 * own fakes and pass them in.
 */
import { MuapiGenerationAdapter } from './generationAdapter'
import { createMuapiMediaCapability, type MediaCapabilityOptions } from './mediaCapability'
import type { RunMode } from './planner'
import { createPublishEngineFromExisting, type ExistingPublishFunctions, type PublishEngine } from './publish/engine'
import { MuapiPublishService } from './publish/service'
import { createMuapiSocialProviders } from './publish/socialProvider'
import type { KeyValueStore } from './store'
import { createDirectMuapiTransport, createProxyMuapiTransport, type MuapiTransport } from './transport'

export type TransportConfig =
  | MuapiTransport
  | { kind: 'direct'; getApiKey: () => string | null | undefined; baseUrl?: string }
  | { kind: 'proxy'; getApiKey: () => string | null | undefined; proxyUrl: string }

export function resolveTransport(cfg: TransportConfig): MuapiTransport {
  if ('submit' in cfg) return cfg
  return cfg.kind === 'direct'
    ? createDirectMuapiTransport({ getApiKey: cfg.getApiKey, baseUrl: cfg.baseUrl })
    : createProxyMuapiTransport({ getApiKey: cfg.getApiKey, proxyUrl: cfg.proxyUrl })
}

export interface MuapiServicesConfig {
  tenantId: string
  mode: RunMode
  store: KeyValueStore
  transport: TransportConfig
  publish?: {
    /** `publishOne`, `buildPublishPayload`, deps and getApiKey from the host's existing orchestrator / payload builder. */
    existing: ExistingPublishFunctions
    externalUserId: string
    verifyApproval?: ConstructorParameters<typeof MuapiPublishService>[0]['verifyApproval']
    requireDiscoveredAccounts?: boolean
    engine?: PublishEngine
  }
}

export function createMuapiServices(cfg: MuapiServicesConfig) {
  const transport = resolveTransport(cfg.transport)
  const generation = new MuapiGenerationAdapter({ mode: cfg.mode, tenantId: cfg.tenantId, store: cfg.store, transport })
  const publish = cfg.publish
    ? new MuapiPublishService({
        store: cfg.store,
        engine: cfg.publish.engine ?? createPublishEngineFromExisting(cfg.publish.existing),
        transport,
        externalUserId: cfg.publish.externalUserId,
        verifyApproval: cfg.publish.verifyApproval,
        requireDiscoveredAccounts: cfg.publish.requireDiscoveredAccounts,
      })
    : undefined
  return {
    generation,
    publish,
    transport,
    mediaCapability: (opts: Omit<MediaCapabilityOptions, 'adapter'>) => createMuapiMediaCapability({ adapter: generation, ...opts }),
    socialProviders: publish ? createMuapiSocialProviders({ service: publish }) : undefined,
  }
}
