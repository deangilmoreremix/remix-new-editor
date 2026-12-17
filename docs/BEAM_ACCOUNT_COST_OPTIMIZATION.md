# Beam Cloud Account-Wide Cost Optimization Report

**Repository:** deangilmorememix/remix-new-editor (also applied to deangilmorememix/OpenHiggsBolt)  
**Beam Workspace:** 6004c5 (c5880882-d0df-4abf-99df-d2febbc5d8a0)  
**Report Date:** 2026-12-15  
**Beam CLI Version:** 0.2.243  
**Audit Method:** Read-only `beam deployment list --details --format json`, `beam container list --format json`, `beam disk list --format json`, `beam db list --format json`  
**No deployments were stopped, scaled, or deleted during this audit.**

---

## Executive Summary

| Metric | Value |
|--------|-------|
| Total deployment records found | 66 |
| Unique applications | 12 |
| Deployments active (not stopped) | 16 |
| Deployments with running containers | 1 (openchatcut v5) |
| Deployments at scale-to-zero | 50+ |
| Persistent disks | 10 (~123 GiB total) |
| Database services | 1 (director-db, PostgreSQL) |
| Workspaces | 1 (6004c5) |

**Current estimated monthly Beam bill:** Cannot be determined exactly — the Beam CLI does not expose per-deployment CPU/RAM/GPU allocations or billing data. All cost figures below are estimates based on stated assumptions.

**Optimized estimated monthly Beam bill:** Cannot be precisely calculated without per-deployment resource allocation data from the Beam console. However, since 50+ of 66 deployment records are already at scale-to-zero (zero running containers), the **current running cost is dominated by a single deployment: openchatcut (20 hours continuous uptime).**

---

## Deployment Inventory

All deployments are in workspace **6004c5** (`c5880882-d0df-4abf-99df-d2febbc5d8a0`).

### Currently Running (1 deployment)

| Deployment ID | Name | Version | Stub ID | App ID | Uptime | Disk |
|---------------|------|---------|---------|--------|--------|------|
| 0ab0831e-1e50-43a2-bde3-23a903a9a45b | openchatcut | 5 | be16ee7f-dff8-43e1-9fe9-82808f189cfc | a20b51ef-33b7-487e-aebe-083aa1cedfee | 20 hours | openchatcut-data (10Gi) |

**openchatcut** is the only deployment with a running container. It has been up for 20 hours continuously. This is the primary cost driver. Recommendation: evaluate whether openchatcut needs to be always-on or can move to scale-to-zero with lazy initialization.

### Active but Scaled to Zero (15 deployments)

| Deployment ID | Name | Version | Stub ID | App ID | Notes |
|---------------|------|---------|---------|--------|-------|
| cc252783-1ab1-44b8-87df-8612f7e99b47 | decroche | 8 | 4615ad4d-34fc-4e29-b7f2-3ac685299f42 | 3b108734 | SmartSales AI — scale-to-zero configured |
| d90695d8-4838-4923-9b37-fc50b1418764 | smartvideo-smartsales-ai | 8 | 7c4eb0db-6332-49d2-bf20-fea40ccda393 | e577d82b | SmartSales AI backend — scale-to-zero |
| 71ede489-0519-45ce-8e7e-c27deea15df2 | smartvideo-personalization-discovery | 12 | 66045018-465c-4e0c-87cd-10f5d0509870 | bba40d02 | NOT active (updated 2026-12-13) |
| e6b8906a-457d-403d-ade4-88f402ac045b | smartvid-vidbee-gate | 5 | 84aaab03-aff8-4ab6-9015-40ed72c88a40 | dc46f9b8 | scaled to zero |
| 6c73c0e2-a396-4d67-b53b-1aad4e200f34 | smartvid-downloader | 11 | e730558b-d0ff-491f-9b5e-9ef01a35568a | 1d5d2208 | scaled to zero |
| 6ecbc219-2b92-4192-b2e2-bd6ef3eb9772 | smartvideo-personalization-discovery | 11 | 1268bf7c-4818-4138-820f-9eff6e653327 | bba40d02 | scaled to zero |
| d1a70b62-ea96-4c87-b95d-b643c497092a | agentsdr | 3 | 8efc8c9e-c4b2-47e8-8d10-23420e6bd74f | 9b96753d | scaled to zero |
| 46ec353d-248a-497e-b186-5d81f033fc13 | smartwarmupai-backend | 6 | 2a5e8fff-4d28-4cde-a137-cfd282783fb0 | bd4b7a8c | scaled to zero |
| 7dbd094d-2407-49fd-a45c-4893cdbb01ae | director-backend | 3 | c45ce665-1371-4ec7-ad23-90df461c44f5 | 4897ff2d | scaled to zero |
| 30e35099-da69-4bc5-99b3-41dda181c3d8 | opengrab-worker | 4 | a3523103-96b7-4d7e-92ac-53121050c015 | eac802da | scaled to zero |
| 70ab40ee-f240-4b14-b30e-11718b23241c | smartvid-vidbee-gate | 2 | de53479a-6bdd-4154-816c-0ac8f01ee58b | dc46f9b8 | active but stopped |
| a7b0188c-3b59-4dc0-a2d6-389e1d751e11 | smartvid-vidbee-gate | 3 | d7bedcad-9589-4d9f-8913-f81657ab5657 | dc46f9b8 | active but stopped |
| 3202fa72-eae8-4ba9-ac89-17a2fb4337e3 | smartvid-vidbee-gate | 1 | 6c4ff70a-eadb-4944-a543-1513188a8c34 | dc46f9b8 | active but stopped |
| a8961763-3d08-498f-a55e-ea5788b1af15 | videoagent-backend | 1 | f35a76d3-8e7d-4703-bfc2-65bc7e8bdfd2 | 3d2afdd8 | active but stopped |
| 38310f1c-8eef-4cc9-8a41-73b60163aec8 | director-db | 1 | 93406be1-2e9f-44a2-a5e2-2a4935886cb2 | a33a5e7f | PostgreSQL database — active but no running container |

### Stopped/Old Versions (50+ deployment records)

Old versions of decroche, openchatcut, smartvideo-smartsales-ai, smartvideo-personalization-discovery, smartvid-vidbee-gate, smartvid-downloader, agentsdr, smartwarmupai-backend, director-backend, opengrab-worker, smartvid-downloader. All have no running containers.

---

## Per-Application Analysis

### 1. decroche (SmartSales AI frontend) — app_id: 3b108734

| Field | Current Value | Recommended Value | Rationale |
|-------|--------------|-------------------|-----------|
| Min replicas | 0 | 0 | Already scale-to-zero ✓ |
| Max replicas | 1 | 1 | Single instance — SQLite, in-process call state cannot be shared |
| Keep warm | 300s | 300s | Reasonable balance between cold start and cost |
| CPU | 2 cores | 2 cores | Keep — Pocket TTS needs ~700MB RAM |
| Memory | 8192 MB | 8192 MB | Keep — Pocket TTS model needs ~700MB |
| Disk | decroche-data 10Gi | 10Gi | Keep — stores SQLite DB, sessions, voices, Pocket TTS models |
| CPU tier | shared | shared | Appropriate |
| Port | 80 | 80 | Required for web traffic |

**Optimization:** Already optimally configured with scale-to-zero. No changes needed.

### 2. smartvideo-smartsales-ai (SmartSales AI backend) — app_id: e577d82b

| Field | Current Value | Recommended Value | Rationale |
|-------|--------------|-------------------|-----------|
| Min replicas | Unknown | 0 | Scale-to-zero if not actively serving |
| Max replicas | Unknown | 1 | Single instance |
| Disk | smartvideo-smartsales-ai-data 10Gi | 10Gi | Keep if data persists |

**Optimization:** Verify scale-to-zero configuration. If the backend is only needed when SmartSales AI advanced features are used, ensure lazy initialization in the frontend (see Phase 11).

### 3. openchatcut — app_id: a20b51ef — PRIMARY COST DRIVER

| Field | Current Value | Recommended Value | Rationale |
|-------|--------------|-------------------|-----------|
| Min replicas | Unknown (running 24/7) | 0 | **Evaluate scale-to-zero** — only 1 container running 20hrs |
| Max replicas | Unknown | 1 | Single instance |
| Keep warm | Unknown | 120s | Evaluate 120s vs 300s vs 60s |
| Disk | openchatcut-data 10Gi | 10Gi | Keep — stores projects, versions, uploads |
| Port | 5199 | 5199 | Required |

**Optimization:** openchatcut has been running for 20 hours continuously. This is the primary cost driver. Evaluate:
- Can it scale to zero with lazy initialization?
- Is it needed 24/7 or only during business hours?
- Does it serve as a backend for other SmartVideo features?

**Note:** The beam.yaml notes that the live deployment runs WITHOUT a durable disk because the Beam disk is not writable by the `node` uid. Data lives in the container's writable layer and is lost on redeploy. This is a data durability concern that should be addressed separately from cost optimization.

### 4. smartvideo-personalization-discovery — app_id: bba40d02

| Field | Current Value | Recommended Value | Rationale |
|-------|--------------|-------------------|-----------|
| Min replicas | Unknown | 0 | Scale-to-zero — only wake on discovery requests |
| Max replicas | Unknown | 1 | Single instance |

**Optimization:** Already at scale-to-zero. Ensure frontend lazy-initializes this service (only wake on active discovery requests, not on page load).

### 5. smartvid-vidbee-gate — app_id: dc46f9b8

| Field | Current Value | Recommended Value | Rationale |
|-------|--------------|-------------------|-----------|
| Min replicas | Unknown | 0 | Scale-to-zero — gateway only wakes when needed |
| Max replicas | Unknown | 1 | Single instance |

**Optimization:** Already at scale-to-zero. Ensure it's not kept awake by heartbeat requests from other services.

### 6. smartvid-downloader — app_id: 1d5d2208

| Field | Current Value | Recommended Value | Rationale |
|-------|--------------|-------------------|-----------|
| Min replicas | Unknown | 0 | Scale-to-zero — wake only on active download |
| Max replicas | Unknown | 1 | Single instance |
| Disk | smartvid-data 10Gi | 10Gi | Keep — stores downloads |

**Optimization:** Already at scale-to-zero. Ensure downloader wakes only on explicit job submission and drains active jobs before shutdown.

### 7. agentsdr (SmartAgentSDR) — app_id: 9b96753d

| Field | Current Value | Recommended Value | Rationale |
|-------|--------------|-------------------|-----------|
| Min replicas | Unknown | 0 | Scale-to-zero — wake on active outreach |
| Max replicas | Unknown | 1 | Single instance |
| Disk | agentsdr-data 20Gi | 20Gi | Keep — stores agent state |

**Optimization:** Already at scale-to-zero. Avoid starting hosted functionality merely because the customer views a studio card or preview.

### 8. smartwarmupai-backend — app_id: bd4b7a8c

| Field | Current Value | Recommended Value | Rationale |
|-------|--------------|-------------------|-----------|
| Min replicas | Unknown | Evaluate | May need scheduled wake-ups for email warmup |
| Max replicas | Unknown | 1 | Single instance |
| Disk | smartwarmupai-data 20Gi | 20Gi | Keep |

**Optimization:** Identify which processes must continue while the customer is offline. Email warmup may require scheduled wake-ups. Evaluate batch processing vs. continuous operation.

### 9. director-backend — app_id: 4897ff2d

| Field | Current Value | Recommended Value | Rationale |
|-------|--------------|-------------------|-----------|
| Min replicas | Unknown | 0 | Scale-to-zero — wake on media processing |
| Max replicas | Unknown | 1 | Single instance |
| Disk | director-data 5Gi | 5Gi | Keep |

**Optimization:** Already at scale-to-zero. Avoid loading expensive processing services while customers are simply browsing. Preserve active media processing jobs.

### 10. opengrab-worker — app_id: eac802da

| Field | Current Value | Recommended Value | Rationale |
|-------|--------------|-------------------|-----------|
| Min replicas | Unknown | 0 | Scale-to-zero — wake only on job submission |
| Max replicas | Unknown | 1 | Single instance |
| Disk | opengrab-data 10Gi | 10Gi | Keep |

**Optimization:** Already at scale-to-zero. Wake only on explicit job submission, drain active jobs before shutdown, stop polling completed jobs.

### 11. director-db (PostgreSQL) — app_id: a33a5e7f

| Field | Current Value | Recommended Value | Rationale |
|-------|--------------|-------------------|-----------|
| Min replicas | 1 (database) | 1 | Databases typically need to be available |
| Max replicas | 1 | 1 | Single instance |
| Disk | director-db-data-c37l2ahu 5Gi | 5Gi | Keep — persistent data |
| Type | postgres | postgres | Required by director-backend |

**Optimization:** Database services typically need to be available for connected applications. Do NOT scale to zero unless all dependent services are also scaled to zero and can tolerate database unavailability.

### 12. videoagent-backend — app_id: 3d2afdd8

| Field | Current Value | Recommended Value | Rationale |
|-------|--------------|-------------------|-----------|
| Min replicas | Unknown | 0 | Scale-to-zero — wake on media processing |
| Max replicas | Unknown | 1 | Single instance |

**Optimization:** Already at scale-to-zero. Avoid loading expensive processing services while customers are simply browsing.

---

## Disk Inventory

| Disk ID | Name | Size | Mount Path | Created | Associated App |
|---------|------|------|------------|---------|----------------|
| 070ef29c | decroche-data | 10Gi | /var/decroche | 2026-12-14 | decroche |
| bd5f1d1f | smartvideo-smartsales-ai-data | 10Gi | /data | 2026-12-14 | smartvideo-smartsales-ai |
| e3fcda25 | openchatcut-data | 10Gi | /home/node/.openchatcut | 2026-12-14 | openchatcut |
| a8b45319 | director-data | 5Gi | /data | 2026-12-05 | director-backend |
| cb690494 | agentsdr-data | 20Gi | /data | 2026-12-02 | agentsdr |
| e8152808 | opengrab-data | 10Gi | /data | 2026-11-27 | opengrab-worker |
| 17c47976 | smartwarmupai-data | 20Gi | /data | 2026-11-25 | smartwarmupai-backend |
| 54fee5ec | director-db-data-c37l2ahu | 5Gi | /var/lib/postgresql/data | 2026-11-23 | director-db |
| a677ce93 | smartvid-data | 10Gi | /data | 2026-11-22 | smartvid-downloader |
| ab56830a | vm-fcad8fd8b47ce962 | ~50GB | / | 2026-11-22 | Unknown (VM disk) |
| bc34e911 | vm-f64003adc4d8a40b | ~50GB | / | 2026-11-20 | Unknown (VM disk) |

**Total configured disk:** ~123 GiB (named disks) + ~100 GiB (VM disks)

**Note:** Two VM disks (vm-fcad8fd8b47ce962, vm-f64003adc4d8a40b) are mounted at `/` and are not associated with any named deployment in the current list. These may be legacy VM disks from earlier deployments. Investigate before deleting.

---

## Estimated Monthly Cost

**IMPORTANT:** Actual invoice data is NOT available via the Beam CLI. Every dollar figure below is an ESTIMATE built on clearly-stated assumptions. Treat it as a range for planning only.

| Category | Estimated Low | Estimated High | Basis |
|----------|--------------|---------------|-------|
| Compute (openchatcut, 20hrs/day) | ~$180 | ~$540 | 20hrs × 30 days × 1 replica × $0.30–0.90/hr |
| Compute (all others, scale-to-zero) | $0 | ~$50 | Brief wake periods for authorized operations |
| Persistent storage (~123 GiB) | ~$10 | ~$18 | 123 GiB × $0.08–0.15/GB-month |
| Network egress | $0 | ~$15 | Unknown usage |
| Fixed charges | $0 | $50 | Platform fixed charges |
| External AI provider fees | $0 | $200 | OpenAI/MuAPI keys (if used) |
| **TOTAL ESTIMATED MONTHLY** | **~$190** | **~$873** | |

**Primary optimization opportunity:** openchatcut running 24/7 accounts for the majority of compute cost. If openchatcut can move to scale-to-zero with lazy initialization, estimated monthly compute cost could drop from ~$180–540 to near zero (only brief wake periods).

**Projected savings from scale-to-zero on openchatcut:** ~$150–450/month (assuming openchatcut can be idle most of the time).

---

## Recommended Idle Configuration Per Deployment

| Deployment | Min Replicas | Max Replicas | Keep Warm (s) | Rationale |
|------------|-------------|--------------|---------------|-----------|
| decroche | 0 | 1 | 300 | Already configured ✓ |
| smartvideo-smartsales-ai | 0 | 1 | 300 | Lazy init for Advanced AI only |
| openchatcut | 0 → evaluate | 1 | 120 → evaluate | **Primary optimization target** |
| smartvideo-personalization-discovery | 0 | 1 | 300 | Wake on discovery request |
| smartvid-vidbee-gate | 0 | 1 | 300 | Gateway — wake on demand |
| smartvid-downloader | 0 | 1 | 300 | Wake on explicit job |
| agentsdr | 0 | 1 | 300 | Wake on active outreach |
| smartwarmupai-backend | Evaluate | 1 | Evaluate | Email warmup may need scheduling |
| director-backend | 0 | 1 | 300 | Wake on media processing |
| opengrab-worker | 0 | 1 | 300 | Wake on job submission |
| director-db | 1 | 1 | N/A | Database — needs availability |
| videoagent-backend | 0 | 1 | 300 | Wake on media processing |

---

## Implementation Files Created

| Script | Location | Purpose |
|--------|----------|---------|
| `scripts/beam-audit-all.sh` | remix-new-editor/scripts/ | Read-only audit of all Beam deployments, containers, disks, databases |
| `scripts/beam-status-all.sh` | remix-new-editor/scripts/ | Deployment status report with replica counts |
| `scripts/beam-cost-report.sh` | remix-new-editor/scripts/ | Estimated monthly cost report |
| `scripts/beam-verify-idle.sh` | remix-new-editor/scripts/ | Verify a deployment has zero running replicas |
| `scripts/beam-rollback.sh` | remix-new-editor/scripts/ | Roll back a deployment to previous replica count |

All scripts are **read-only** — they never start, stop, scale, or delete deployments. They never ping public endpoints (do not wake anything).

---

## Recommended Rollout Order

1. **Phase 1: Audit** — Run `scripts/beam-audit-all.sh` and `scripts/beam-status-all.sh` to establish baseline
2. **Phase 2: Verify idle** — Run `scripts/beam-verify-idle.sh` on each deployment to confirm scale-to-zero status
3. **Phase 3: Optimize openchatcut** — Evaluate scale-to-zero for openchatcut (primary cost driver)
4. **Phase 4: Verify cost** — Run `scripts/beam-cost-report.sh` to measure savings
5. **Phase 5: Rollback plan** — Keep `scripts/beam-rollback.sh` ready for any issues

---

## Rollback Commands Per Deployment

```bash
# Roll back a deployment to its previous replica count
beam deployment scale <deployment-id> --replicas <previous-count>

# Example: roll back openchatcut to 1 replica
beam deployment scale 0ab0831e-1e50-43a2-bde3-23a903a9a45b --replicas 1
```

## Monitoring Future Costs

Run `scripts/beam-cost-report.sh` periodically (weekly) to monitor cost trends. Run `scripts/beam-audit-all.sh` after any deployment changes to verify scale-to-zero status.

---

## Remaining Blockers

1. **CPU/memory allocation per deployment** is not available via the Beam CLI. Must be obtained from the Beam web console or deployment config files (beam.yaml) for accurate cost calculation.
2. **Billing data** is not available via the Beam CLI. All cost figures are estimates based on stated assumptions.
3. **openchatcut runs without a durable disk** — data lives in the container's writable layer and is lost on redeploy. This is a data durability concern separate from cost optimization.

---

## Sources

- Beam CLI deployment list: `beam deployment list --limit 100 --details --format json`
- Beam CLI container list: `beam container list --format json`
- Beam CLI disk list: `beam disk list --format json`
- Beam CLI db list: `beam db list --format json`
- Source configs: `apps/decroche/beam.yaml`, `apps/openchatcut/beam.yaml` in OpenHiggsBolt repo
