# Wave 3: Scrapling business profile, visual sync, variables

How it was run: `tests/e2e/wave3-scrapling-visual.spec.js` (real Chromium, real app, Piper voice, Whisper base timing, render and download).
The Scrapling Python library (0.5.4, `Fetcher` + `Selector`) reads two local HTTPS fixture sites (Acme Dental, Bright Bakery, `scripts/speech-live/scrapling/`).
The deployed Beam worker is not started: the three endpoints the studio calls (`research-business`, `discover-assets`, `outreach/site-shot`) are answered by the test with what Scrapling read.
Everything else (Find business assets panel, Smart Speech "From the website", approval, voicing, cue placement, render) is the real app.

| Run | Layout | Exported MP4 | Cue | Spoken (Whisper) | Appears (frame region pixels + OCR) |
|---|---|---|---|---|---|
| R1 | product-showcase | R1-acme-product.mp4 | logo 0.87 s | "AcneDental" 0.96 s | +0.20 s (one 0.2 s sample step; PASS) |
| R1 |  |  | product 5.23 s | "teeth" 5.38 s | +0.20 s (one 0.2 s sample step; PASS) |
| R1 |  |  | offer 7.87 s | "free" 7.94 s | +0.20 s (one 0.2 s sample step; PASS) |
| R2 | service-promotion | R2-acme-service.mp4 | logo 0.83 s | "Accidental" 0.88 s | +0.20 s (one 0.2 s sample step; PASS) |
| R2 |  |  | service 4.43 s | "Canal" 4.9 s | +0.20 s (one 0.2 s sample step; PASS) |
| R3 | product-showcase | R3-acme-screenshot.mp4 | screenshot 5.10 s | "website." 5.74 s | +0.20 s (one 0.2 s sample step; PASS) |
| R4 | special-offer (second recipient) | R4-bright-offer-cta.mp4 | offer 5.53 s | "offer" 5.2 s | +0.20 s (one 0.2 s sample step; PASS) |
| R4 |  |  | cta 7.20 s | "Order" 7.28 s | +0.20 s (one 0.2 s sample step; PASS) |

Items never appear before their cue (the region is unchanged until then) and now appear within one sample step (0.2 s) after it. Before the fix they appeared 1.2 to 2.2 s late: the Preview step's frame rate was changed from 30 to 24 after the cues were planned, and layer frames were not rescaled (about 1.25 times later). The spec's pass limit is now 0.7 s (it was 2.2 s).
Recipient isolation: `R4-isolation-ocr.json` (18 frames of the Bright video, none of the Acme words found) and the Bright transcript.
Untrusted text: the hostile fixture offer is shown as plain text, never ticked, never spoken (no transcript contains it).
`run.json` holds the profile panel text, the facts list, the line texts and the network hosts (no paid host). `scrapling-profiles.json` is the extracted profile.
Two app bugs were found and fixed on the way: a plan item with no alternatives crashed the Personalization modal on the product and special-offer layouts, and cue planning used the placeholder video length so product, offer and call-to-action cues were dropped as "after the end of the video".
