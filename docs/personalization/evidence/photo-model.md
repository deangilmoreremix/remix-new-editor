# Real photo-check model run (PM-15-14)

Run with `scripts/check-photo-model.mts` (command in the file header), over `video/personalized-gallery/public/biz` (34 stock photos plus 12 logos).
Raw numbers: `photo-model.json`. Runtime: Node 22 + onnxruntime-node, **not a browser**.

| Measured | Value |
|---|---|
| Model | `Xenova/clip-vit-base-patch32`, q8, OpenAI CLIP (MIT) |
| Download | 155.9 MB (the app said 90 MB; now corrected to 156 MB) |
| Start-up incl. download | 3.9 s |
| Per photo | median 146 ms, max 219 ms |
| Process memory | 68 MB before, 555 MB after (Node, not browser) |
| Agreed with my file-name labels | 27 of 46 |

By kind: logos 11/12, people 4/4, products 4/6, interiors 5/7, vehicles 2/3, teams 1/2, **storefronts 0/3, completed work 0/5, unrelated 0/4**.

What this means: the model is a useful second opinion for logos, people and interiors and weak for storefronts, finished work and unrelated scenery
(landscapes were read as product or person). The labels are one person's reading and the set is small and well framed, so this is **not** an accuracy figure for real website photos.
Because of that the app only ever *suggests* a different kind, needs the model to be fairly sure, never touches photos already placed in a video slot, and changes nothing until the customer presses Change. The website's own page context stays the primary signal.
Not measured: browser speed and memory, photos the site does not allow the browser to read, services, facilities, galleries and backgrounds (the prompt list has no such kinds).
