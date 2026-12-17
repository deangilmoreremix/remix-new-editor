# Beam deployment guide

All Beam services are listed in `deploy/beam-manifest.json` (source file, deploy command, watched backend paths, and the size/tier/keep-warm the repo source sets).
Deploys run from a machine where the Beam CLI is signed in (`beam doctor`). They cannot run from the cloud coding sandbox, whose proxy blocks the CLI's gRPC connection.

## Commands (all print a plan first; nothing changes Beam unless you add `--apply`)

| Command | What it does | Wakes containers? |
|---|---|---|
| `npm run beam:status` | Active services, size, tier, keep-warm, running container counts | No (control plane only) |
| `npm run beam:audit` | Findings: always-on, old active versions, drift from the repo, tier candidates. Exit 1 if any *high* | No |
| `npm run beam:cost` | Hourly price estimates at the manifest's reference rates. Never an invoice | No |
| `npm run beam:optimize` | Dry-run plan of cost steps with the approval each needs | No |
| `npm run beam:verify:idle` | Checks containers are scaled to zero (exit 0 none, 1 always-on running, 2 inside keep-warm) | No |
| `npm run beam:deploy:changed` | Which services changed since their recorded deploy commit (`--since <ref>` for a first run). Dry run; `-- --apply` deploys, one at a time | Deploy only |
| `npm run beam:deploy:all` | Every deployable service. Dry run; `-- --apply` deploys | Deploy only |
| `npm run beam:verify` | `scripts/verify-beam.sh` (CLI sign-in, source checks) | No |
| `npm run beam:rollback -- --service <name>` | Plan to restore the previous version; `--apply` only starts it | Starts a version |
| `npm run test:beam` | Unit tests for these tools and the ChatCut supervisor | No |

Sign-in for the read commands: they use Beam's REST API with `BEAM_TOKEN` (a workspace token from the Beam dashboard). Without a token use `--from-file <dir>` with saved `deployments.json` and `containers.json`.

## Rules the tools follow

- Frontend-only changes never deploy Beam: only the backend paths listed under `watch` in the manifest count.
- `director-db`, `openchatcut`, and services with `deployable: false` are never deployed by these commands.
- After each `--apply` deploy the commit is recorded in `deploy/beam-deployed.json`, so the next `beam:deploy:changed` compares against it.
- `--apply` never stops, scales down or deletes anything, and never touches a disk.

## Order for a normal change

1. `npm run test:beam` and the service's own tests locally.
2. `npm run beam:deploy:changed` and read the plan.
3. `npm run beam:deploy:changed -- --apply`.
4. Update the endpoint reference (see `docs/BEAM_SERVICE_INVENTORY.md`), then `npm run beam:verify` and `npm run beam:verify:idle` after the keep-warm time.

## Not done: automatic GitHub Actions deploys

`CLAUDE.md` says checks and deploys are Netlify only and not to add GitHub Actions. Auto-deploy on merge would need an exception to that rule and a Beam token stored as a repository secret. It is not built.
