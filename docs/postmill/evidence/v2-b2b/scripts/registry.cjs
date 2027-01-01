// Boots a SECOND AppModule instance without a listener (same built tree, same env) to read the registries. No function runs, no provider is called.
const fs = require('fs'); const path = require('path'); const { createRequire } = require('module')
const T = '/tmp/claude-0/s/590833020237/scratchpad/v2b2b/tree/'
const be = path.join(T, 'apps/backend'); process.chdir(be)
const reqBe = createRequire(path.join(be, 'package.json'))
const dist = path.join(be, 'dist/apps/backend/src')
require(path.join(dist, 'register-provider-paths.js'))
;(async () => {
  const { NestFactory } = reqBe('@nestjs/core')
  const { AppModule } = require(path.join(dist, 'app.module.js'))
  const app = await NestFactory.create(AppModule, { logger: false, abortOnError: false, rawBody: true })
  await app.init()
  const tok = require(path.join(be, 'dist/libraries/nestjs-libraries/src/providers/provider-kernel.token.js')).PROVIDER_KERNEL
  const manifests = app.get(tok, { strict: false }).listManifests().map((m) => `${m.domain}/${m.providerId}@${m.version}`).sort()
  const { IntegrationManager } = require(path.join(be, 'dist/libraries/nestjs-libraries/src/integrations/integration.manager.js'))
  const mgr = app.get(IntegrationManager, { strict: false })
  const { IntegrationValidationTool } = require(path.join(be, 'dist/libraries/nestjs-libraries/src/chat/tools/integration.validation.tool.js'))
  const tool = new IntegrationValidationTool(mgr).run()
  const { InngestService } = require(path.join(be, 'dist/libraries/nestjs-libraries/src/inngest/inngest.service.js'))
  const fns = app.get(InngestService, { strict: false }).getFunctions().map((f) => String(f.opts?.id ?? (typeof f.id === 'function' ? f.id() : f.id)))
  fs.writeFileSync(path.join(process.env.RIG_DIR, 'registry.json'), JSON.stringify({ total: manifests.length, social: manifests.filter((m) => m.startsWith('social/')), allowed: mgr.getAllowedSocialsIntegrations(), schemaPlatformText: String(tool.inputSchema.shape.platform.description), inngest: fns }, null, 1))
  console.log('registry written'); await app.close(); process.exit(0)
})().catch((e) => { console.error('FAILED', e.stack || e); process.exit(1) })
