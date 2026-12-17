# Real renderer evidence — remix-new-editor (renderer path only)

Produced by `tools/postmill-render-harness/run.mjs`, which drives the real
`exportPersonalizedVideo` (`@remotion/web-renderer`) in headless Chromium through
`buildFactoryProjects` + `createBulkRenderQueue`, product-showcase layout, 10 deterministic businesses.

- Result: 10 projects, 10 MP4 rendered, 0 failed, wall 77.1 s, 0 paid-generation requests counted.
- Each MP4: H.264 1920x1080 30 fps, AAC 48 kHz, 5.013 s, ~1.85 MB, 10 distinct SHA-256 (see report JSON).
- Contact sheets: frame at 2.0 s and end card at 4.5 s for all 10 rows.

NOT PM-17: this bypasses the original Postmill Bulk Create dialog. MP4s are not committed.

Alignment fix (re-render, same 10 rows): landscape product-showcase geometry moved in
`preview/presets.ts` (logo 0.14 wide at top-left, text column x=0.27 below it, headline scale 0.036).
Contact sheet re-inspected: logo no longer touched by text, long headlines (Summit Roofing, Harbor Coffee,
Maple Street) end clear of the product image. Remaining notes: headline repeats the business-name prefix
(data choice); business-introduction layout omits the offer by design; 9:16 and 1:1 not yet re-inspected here.
