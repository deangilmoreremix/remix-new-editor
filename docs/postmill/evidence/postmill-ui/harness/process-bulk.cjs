// DEV HARNESS (not part of Postmill): Inngest is off in the local rig, so the queued bulk job is never picked up.
// This runs the SAME service method the Inngest function calls (DesignBulkCreateService.processBulkCreate) once for a job id.
require('reflect-metadata');
const base = '/tmp/postmill-run/postmill/apps/backend/dist';
require(base + '/apps/backend/src/register-provider-paths');
const { NestFactory } = require('@nestjs/core');
const { AppModule } = require(base + '/apps/backend/src/app.module');
const { DesignBulkCreateService } = require(base + '/libraries/nestjs-libraries/src/media/design-render/design-bulk-create.service');
(async () => {
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error'] });
  const svc = app.get(DesignBulkCreateService, { strict: false });
  for (const id of process.argv.slice(2)) { await svc.processBulkCreate(id); console.log('processed', id); }
  await app.close(); process.exit(0);
})().catch((e) => { console.error('harness failed', e.message); process.exit(1); });
