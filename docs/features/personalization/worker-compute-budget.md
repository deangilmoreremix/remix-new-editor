---
name: Worker compute budget and usage
area: personalization
status: beta
added: 2026-12-11
pr: deangilmoreremix/remix-new-editor#502
route: Behind the scenes: the discovery worker's /usage route and its crawl limits
code:
  - services/scrapling-worker/app.py
tests:
  - services/scrapling-worker/tests/test_compute_budget.py
  - services/scrapling-worker/tests/test_concurrency_gate.py
  - services/scrapling-worker/tests/test_job_limits.py
---

## What it does
The discovery worker keeps a running total of the time it has been busy, counting crawls that are still running. If `SCRAPLING_BUSY_SECONDS_BUDGET` is set, new crawls are refused with a clear message once that time is used, and crawls already started keep running. `/usage` (token required) shows the busy time, the budget left, the active and maximum crawls, and the per-crawl time limit.

## Cost
A cost figure appears only when the deployment sets `SCRAPLING_COST_PER_BUSY_SECOND`; it is that rate times the busy seconds and is labelled an estimate, not a bill. With no rate set, no figure is shown. The Beam dashboard and the app's own limits remain the source of truth for money.

## Limits
The total is per worker process and resets when the worker scales to zero. It guards against runaway use; it is not a billing record.

## How to test
Set a small budget, run crawls until it is used, and the next `/discover` call returns 429 with a "budget" message. `/usage` should show the budget exhausted.

Status: covered by unit tests (7 for the budget, with the concurrency and time-limit tests). Not yet run on a deployed worker.
