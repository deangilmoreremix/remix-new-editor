# Beam rollback guide

Beam keeps every deployed version. A rollback means: make the previous version reachable, point callers at it, check it, then retire the bad one.

1. `npm run beam:rollback -- --service <name>` prints the previous version, its deployment id, whether it is still active, and its address (`https://<stub_id>-<port>.app.beam.cloud`).
2. If it is inactive, `npm run beam:rollback -- --service <name> --apply` runs `beam deployment start <id>`. That is all `--apply` does.
3. Point the endpoint reference at that address: `public/_redirects` for the gate and warmup lines, or the `public.service_endpoints` row (`scripts/beam-deploy-registered.mjs`) for services read at runtime. Redeploy the site.
4. `npm run beam:verify`, then use the app once.
5. Only with owner approval, stop the bad version: `beam deployment stop <id>`.

Disks and databases are never touched by rollback. Data on a durable disk is shared by the versions of one service, so a rollback to an older version must be compatible with the data the newer version wrote.

Warning: `scripts/beam-rollback.sh` only re-applies a replica count with `beam deployment scale`; it does not restore a version. Use the command above.
