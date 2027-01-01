# Studio browser check: Personalization Modal reachability per studio

Real Chromium (Playwright), real app on a local vite dev server, `?dev` auth bypass (existing `isDevBypass` in `src/lib/apiKeyManager.js`, no source edited, no credentials). Network: every non-local request aborted and recorded (only Google Fonts, remotion.pro usage ping and, on the landing run, one Supabase storage GET were attempted); `/api/personalization/*` answered by the journey-harness fixtures (research-business, discover-assets); `/functions/v1/muapi-proxy` (the app's own start-up POST) was blocked, and in the Photo Studio, Brand DNA, Motion Director and Timeline runs it was answered locally with a fixture image URL (no paid call left the machine). No AI, MuAPI, Beam, Stripe or Supabase write request reached the network. Driver scripts: scratch only (based on `harness/journey/common.mjs`); per-run results in `evidence/studios57/*-result.json`.

Each run: open the studio -> its own Personalize entry -> modal -> Advanced Editing -> stub "find my brand" (business name 127 characters) -> overlays editor -> Headline typography -> Shapes panel (add bar chart, badge, star) -> layout quality -> Simple mode Step 4 -> export settings; Personalizer, Lead Finder and Viral also rendered and downloaded an MP4.

| Studio | Reachable | Modal opens | New features seen (testids) | Export OK | Notes |
|---|---|---|---|---|---|
| Personalizer (`personalizer`) | Y | Y (the "Personalize" button) | all: shape-chart(+controls), shape-badge-controls, shape-mask-target, typo-weight/italic/paragraph-spacing, match-widths, layout-quality-toggle + bar + fix-all, export-transparent, WebM/GIF/WebP, extra-format-4x3/21x9 (after render) | Y, 1920x1080 h264 150 frames 5 s | long name wrapped to 2 lines in preview and MP4 |
| Lead Finder (`leadfinder`) | Y | Y ("Find leads") | same set | Y, same probe | "Find leads" also needs `/api/personalization/leads` (401 stubbed: "Sign in to see leads", modal still opens) |
| Smart Video Viral (`viral`) | Y | Y ("Personalize This Demo") | same set | Y | card feed comes from a local fallback (160 prompts) when the GitHub feed is blocked |
| Photo Studio (`photo-studio`) | Y | Y (needs a generated photo: generation answered with a local fixture) | same set (image source, 1:1) | not run | Personalize button exists only after a generation, so without a real or mocked generation it is not reachable |
| Brand DNA (`brand-dna`) | Y (brand seeded in localStorage) | Y ("Personalize", needs a brand with a screenshot) | same set (16:9 image source) | not run | |
| Motion Director (`motion-director`) | Y (first compile of this page takes about 90 s on the dev server) | Y ("Brand Kit" button, prompt-only brand source) | shapes, badge, mask, typography, weight/italic/paragraph, match widths, export settings WebM/GIF/WebP; layout-quality toggle and Step 4 bar NOT seen (no Advanced toggle in this entry; Step 4 not reached) | not run | one-click fix-all control present |
| Timeline editor (`timeline`) | Y (CineGen editor, project created) | N, no entry | n/a | n/a | the routed Timeline is CineGen (`src/cinegen/mount.tsx`); it has no `openPersonalization` call. It only reuses the shared design catalog (`getRemotionDesignTemplate`) and Openverse. The legacy `src/components/TimelineEditorPage.jsx`, which does open the modal (rail "Personalization", "Open Personalize"), is not routed |
| Outreach Studio (`outreach`) | Y | N, no entry | n/a | n/a | page only links to Lead Finder ("Open Lead Finder", prospects picker); no modal call |
| Social (`social`) bulk bridge | BLOCKED | n/a | n/a | n/a | signed-out/dev shows the locked PREVIEW ("upgrade to SmartVideo full access"); the bulk bridge (`PostmillBulkBridgeHost`) mounts only after the Postmill session endpoint succeeds, which needs real login/entitlement |
| Landing demos (`landing`, personalizeDemo / minimax "Personalize the X demo", 40 buttons) | Y | Y, anonymous access | Advanced toggle visible; the anonymous modal has no find-my-brand box and renders are gated by "Sign in to create", so Advanced features and export were not exercised | N (by design: sign in to create) | In-studio demo rails (`DemoCard.jsx`) use the same `personalizeDemoAsset` path, not separately opened |

## Same shared composition, older copies

Every opened modal came from the one React root `#remix-personalization-root` created by `src/features/personalization/mount.jsx` (all studios call `openPersonalization`/`openDemoPersonalization`/`openViralPersonalization`; code and DOM agree, and the identical testid set appeared in every studio). There is exactly one `PersonalizationComposition.tsx` and one `webExport.ts` of the personalization stack (`src/features/personalization/shared/personalization/`). No older copy was found. Other, unrelated compositions: `apps/shotcraft/workbench/src/preview/Composition.tsx` + `host/webExport.ts` (Shotcraft's own project format), `apps/video-agent-studio/.../TimelineComposition.tsx`, CineGen's own editor render path. These are separate products, not stale personalization code.

## Export versus preview (headline)

Personalizer and Lead Finder, long business name, 16:9, source clip plus a bar chart, badge and star: Step 4 preview word rectangles (900 px frame) put line 1 ("The International ... and") at 18.8 to 660.6 px (2.1% to 73.4%) and line 2 ending at 644.6 px (71.6%); nothing outside the frame. The decoded MP4 frame (ffmpeg, 1.5 s / 2.5 s) shows the same two-line wrap with line 1 ending at about 73.6% and line 2 at about 71.6% of the width (read from the frame; approximate, not pixel-measured). End card at 4.7 s wraps the name to three centred lines. Shapes appear later in the clip (gray bar chart region seen at 2.5 to 3.5 s) so they were exported, but their pixel fidelity was not measured here. Probes: `evidence/studios57/mp4-probe/*.txt`.

## Not done / caveats

- Photo Studio, Brand DNA and Motion Director exports not run (two exports besides the Personalizer were enough for the brief; the modal and export settings were the same component).
- The 4:3 and 21:9 extra shapes and the transparent WebM / GIF / WebP controls were confirmed present (testids, Step 4 and after render) but only the default MP4 was rendered; no extra shape, WebM, GIF or WebP file was produced here.
- Typography controls were seen and the headline selected, but values (weight, italic, paragraph spacing, match widths) were not changed and re-exported in this check.
- The three first runs (Personalizer, Lead Finder, Viral) saw the app's start-up `POST /functions/v1/muapi-proxy` aborted; later runs answered it with a local fixture.
- Screenshots in `evidence/studios57/` (25 PNG, each under 250 KB; the larger ones were quantised).
- No source defect found; nothing in `src` changed.
