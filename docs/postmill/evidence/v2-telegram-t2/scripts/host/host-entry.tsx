// RIG ONLY (SIMULATED host page): mounts the REAL PostmillBulkBridgeHost component with the REAL approval dialog, the REAL bridge runner/verifier
// and the REAL host-core approval client. Simulated: the signed-in person (a fixed id sent as a header to the rig's approvals server) and
// the render engine (not needed; there are no masters).
import React from 'react'
import { createRoot } from 'react-dom/client'
import { PostmillBulkBridgeHost } from '/home/user/remix-new-editor/src/features/personalization/shared/personalization/PostmillBulkBridgeHost'
import { buildBridgeVerifierConfig } from '/home/user/remix-new-editor/src/features/personalization/shared/personalization/postmillBridgeConfig'
import { createRenderBridgeHost } from '/home/user/remix-new-editor/services/postmill/bridge/src/runner'
import { createHostVerifier } from '/home/user/remix-new-editor/services/postmill/bridge/src/verifier'
import { createApprovalClient } from '/home/user/remix-new-editor/services/postmill/host-core/src/client'

const cfg = (window as any).__RIG__ as { appId: 'smartvid' | 'go'; bridgePublicKey: string; postmillOrigin: string; clerkId: string }
const config = buildBridgeVerifierConfig(cfg.appId, cfg.bridgePublicKey, cfg.postmillOrigin, { allowLoopbackHttp: true })!
;(window as any).__dialogsShown = 0

const startBridge = ((opts: any, win: Window = window) => {
 try {
  const host = createRenderBridgeHost<any>({
    verifier: createHostVerifier(opts.verifier), issueToken: async () => { throw new Error('no token in this rig') },
    masters: [], resolveMaster: async () => null,
    buildProjects: () => ({ projects: [], counts: { rows: 0, ready: 0, invalid: 0, duplicates: 0 } }),
    reshapeAspect: (p: any) => p, createQueue: () => { throw new Error('unused') }, exportVideo: async () => { throw new Error('unused') },
    requestNativePublish: opts.requestNativePublish,
    postTo: (source: any, message: any, origin: string) => source.postMessage(message, origin),
  } as any)
  const detach = host.attach(win)
  return () => { detach(); host.dispose() }
 } catch (e) { console.error('RIG startBridge failed', String((e as any)?.stack || e)); throw e }
}) as any

const client = createApprovalClient({ endpoint: '/approvals', getToken: async () => cfg.clerkId, fetchImpl: ((url: string, init: any) => { (window as any).__approvalCalls = ((window as any).__approvalCalls || 0) + 1; return fetch(url, init) }) as any })

createRoot(document.getElementById('root')!).render(
  <PostmillBulkBridgeHost config={config} appId={cfg.appId} loadCatalog={async () => ({ masters: [], resolve: async () => null })} startBridge={startBridge}
    nativePublishDeps={async () => { (window as any).__dialogsShown++; return { client: client as any, userId: cfg.clerkId } }} getApiKey={() => 'rig-not-a-key'} />
)
