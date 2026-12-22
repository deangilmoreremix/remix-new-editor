# v2-b2b evidence: native Bluesky (patch 0009) on Postmill v2.0.0

- `live-run.txt`: 28 checks against the real built backend (`main.js`, loopback only) with a throwaway local Postgres 16 (migrations 0001 to 0003) and Redis. Throwaway Ed25519 approval key and forged JWTs. No Bluesky host was contacted.
- `registry.json`: registered providers (social = `social/bluesky@v1` only), allowed socials, `integrationSchema` platform text, Inngest function ids.
- `scripts/`: the rig (`env.sh`, `start.sh`, `seed.cjs`, `keys.cjs`, `drive.cjs`, `registry.cjs`). They need a patched tree built at a path you set; they are not run by CI.
- Not covered: a successful publish (needs an owner-approved test account; see `../../BLUESKY_SECURITY_REVIEW.md`), a browser run, the real-database specs.
