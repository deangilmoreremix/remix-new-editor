# Wave 3: Scrapling business profile, visual sync, variables

How it was run: `tests/e2e/wave3-scrapling-visual.spec.js` (real Chromium, real app, Piper voice, Whisper base timing, render and download).
The Scrapling Python library (0.5.4, `Fetcher` + `Selector`) reads two local HTTPS fixture sites (Acme Dental, Bright Bakery, `scripts/speech-live/scrapling/`).
The deployed Beam worker is not started: the three endpoints the studio calls (`research-business`, `discover-assets`, `outreach/site-shot`) are answered by the test with what Scrapling read.
Everything else (Find business assets panel, Smart Speech "From the website", approval, voicing, cue placement, render) is the real app.

| Run | Layout | Exported MP4 | Cue | Spoken (Whisper) | Appears (frame region pixels + OCR) |
|---|---|---|---|---|---|
| R1 | product-showcase | R1-acme-product.mp4 (22 s) | logo 0.77 s | 0.9 s | +0.50 s |
| R1 | | | product 5.20 s | "teeth" 5.28 s | +1.40 s (WHITENING) |
| R1 | | | offer 7.80 s | "free" 7.86 s | +2.20 s |
| R2 | service-promotion | R2-acme-service.mp4 | logo 0.87 s | 0.94 s | +0.40 s |
| R2 | | | service 4.40 s | "Root" 4.52 s | +1.20 s (ROOTCANAL) |
| R3 | product-showcase | R3-acme-screenshot.mp4 | screenshot 5.23 s | "website" 5.82 s | +1.40 s |
| R4 | special-offer (second recipient) | R4-bright-offer-cta.mp4 | offer 5.50 s | "offer" 5.14 s | +1.40 s |
| R4 | | | cta 7.13 s | "Bread" 7.62 s | +2.00 s |

Items never appear before their cue (the region is unchanged until then). The delay after the cue is the layer entry animation.
Recipient isolation: `R4-isolation-ocr.json` (18 frames of the Bright video, none of the Acme words found) and the Bright transcript.
Untrusted text: the hostile fixture offer is shown as plain text, never ticked, never spoken (no transcript contains it).
`run.json` holds the profile panel text, the facts list, the line texts and the network hosts (no paid host). `scrapling-profiles.json` is the extracted profile.
Two app bugs were found and fixed on the way: a plan item with no alternatives crashed the Personalization modal on the product and special-offer layouts, and cue planning used the placeholder video length so product, offer and call-to-action cues were dropped as "after the end of the video".
