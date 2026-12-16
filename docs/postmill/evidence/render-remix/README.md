# Real renderer evidence — remix-new-editor (renderer path only)

Produced by `tools/postmill-render-harness/run.mjs`, which drives the real
`exportPersonalizedVideo` (`@remotion/web-renderer`) in headless Chromium through
`buildFactoryProjects` + `createBulkRenderQueue`, product-showcase layout, 10 deterministic businesses.

- Result: 10 projects, 10 MP4 rendered, 0 failed, wall 77.1 s, 0 paid-generation requests counted.
- Each MP4: H.264 1920x1080 30 fps, AAC 48 kHz, 5.013 s, ~1.85 MB, 10 distinct SHA-256 (see report JSON).
- Contact sheets: frame at 2.0 s and end card at 4.5 s for all 10 rows.

NOT PM-17: this bypasses the original Postmill Bulk Create dialog. MP4s are not committed.

Visual findings (open alignment defects, still to fix):
1. In product-showcase the headline text sits against the logo's lower edge (slight overlap).
2. Long headlines (e.g. row 3, "Summit Roofing Co: Free roof inspection this week") run to the product image edge.
3. Headline repeats the business name prefix (data choice) and shows the offer as a second line; business-introduction layout omits the offer by design.
