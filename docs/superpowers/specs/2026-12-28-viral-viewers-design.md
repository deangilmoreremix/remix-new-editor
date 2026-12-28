# Viral feed viewers (Smart Video Viral and GO-Viral) - design

Status: approved 2026-12-28 (layout, buttons).

## Intent
Clicking any picture or video in either Viral feed opens a full viewer.

## Videos
The existing video viewer (the finished viewer-parity design), with the Viral prompt and actions on the right.

## Images: one new viewer, no video controls
Two columns (picture left, details right); stacked on phones.

- **Above the picture:** Improve Picture, Zoom & View, Info, Full screen.
- **On the picture:** previous/next, position counter.
- **Below:** zoom out, Fit, 100%, zoom in, rotate left/right, flip.
- **Editing row:** Edit with AI, Remove Background, Before / After, Crop, Restore Original
  (Before / After and Restore only after an edit).
- **Details:** breadcrumb, title, tags, prompt with Copy.
- **Actions:** Download image, Get link, Publish to Social, Personalize, Video Pages, Create This Style,
  Regenerate, Save to Assets, Source (only with an original post), Delete (own images only), Edit image ▾.
- **More like this** strip.
- **Full screen:** picture and tools fill the screen; details hidden; Esc or the button returns.

Video Pages opens the same page builder as "Create landing page", so there is one button.
Left out as video-only: captions, retarget, add thumbnail, all transport and sound controls.

## Opening and navigation
The whole card and the trending row open the viewer; card buttons keep their behaviour.
Previous/next follows the list as filtered and sorted.

## Sites
Both Viral feeds, each in its own accent colour.

## Sources reused
Smart Video detail view (`MediaDetailView.js`), Personalize asset viewer (`DiscoveredAssetGrid.tsx`,
`DiscoveredAssetLightbox`), shared viewer's picture/view tools (`PreviewMediaModal.jsx`), result actions
(`lib/resultActions`), GO Library viewer layout.

## Approaches considered
- Two-column, combining existing viewers (chosen).
- Full-screen with a pull-up drawer: hides the prompt, more new work.
- Only connecting the clicks: sites stay different, no image tools.

## Known faults to fix with it (Smart Video Viral)
No click handler on images; the play button stops accepting clicks once autoplay starts;
text ids are read with `parseInt`, breaking several buttons.

## To verify while building
Get link and Publish to Social with a picture; which editors sit under Edit image; editing tools on
pictures hosted on other sites (the browser may refuse to read them).

## Not included
Replacing the other studios' image viewers. Changes to the video player.
