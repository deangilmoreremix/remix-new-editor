# Personalized thumbnails

Built in `src/lib/outreach/thumbnail.js`, `thumbnailLayouts.js`, `thumbnailOverlay.js` and `src/components/outreach/ThumbnailDesigner.js`. Everything is drawn in the browser on a Canvas; nothing is uploaded and nothing costs credits. Tracker rows OS-29 to OS-32.

## What you get

- **30 layouts** built from our own Canvas code using only real assets: your recording (the presenter), the prospect's logo, a screenshot of their site, a picture from their site you approved, a QR code of their page, and words you or their site supplied. A layout that needs something the contact does not have (offer, quote, event, city, services, picture) is marked unavailable and the picker says what is missing; the thumbnail falls back to the classic design.
- Text fits its box and the accent colour is kept readable. The prospect's Google Font is used when it is on the 46-family list (`webFonts.js`); any other font is never loaded.
- **QR layouts** draw a real QR of the prospect's own https link (none for http).
- **Animated GIF thumbnails** (`gifEncode.js`, size-capped), a play-button style choice, smart frame choice (`thumbnailPick.js`: sharpness, lighting, contrast), and face-centred thumbnails.
- **Edit on the picture** (Konva, loaded on demand): drag, resize and rotate your own text, shapes and pictures. The same edits are available as numbers and buttons for the keyboard. Added items are the same for every prospect; the words and pictures inside them change per prospect.
- **Bulk** generation, ZIP download, copy as email HTML, copy personalized link.
- **Click tracking**: the email picture link carries `?tv=<design>`, and the page records one click per viewing session (`thumbnailTrack.js`). Nothing is sent when the viewer opted out.

## Verified and not verified

- Real Chromium: all 30 layouts drawn and looked at (`tests/e2e/outreach-scale/outreach-layouts.spec.js`), the studio flow and a mouse drag (`outreach-layouts-studio.spec.js`), click recording (`outreach-production.spec.js`).
- Not done: pixel comparison with the reference designs, touch editing, scanning a QR with a phone, thumbnail A/B testing, automatic layout recommendation, a text-readability score beyond the contrast and fit rules.
