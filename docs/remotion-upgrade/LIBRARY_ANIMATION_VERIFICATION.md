# Library animation verification (mg:, rui:, tpl: and HyperFrames)

Generated 2026-12-23 by `docs/remotion-upgrade/harness/libverify.mjs` + `libverify-merge.mjs`. libverify.mjs: export (exportPersonalizedVideo -> addLibraryAnimationsToVideo, 1080p, 3 s) decoded with ffmpeg vs the production LibraryAnimationsLayer preview frame, at 0.8 / 1.6 / 2.4 s, compared at 960x540 against the background alone.

| kind | items | PASS | WEAK | FAIL |
|---|---|---|---|---|
| mg | 232 | 211 | 21 | 0 |
| rui | 168 | 152 | 16 | 0 |
| tpl | 118 | 113 | 5 | 0 |
| hf | 147 | 127 | 20 | 0 |

Per item (id, status, export changed px / preview changed px at 0.8 s and 1.6 s and 2.4 s (960x540, threshold 40), parity = worst coverage, max union MAD = mean abs difference over the drawn area):

| id | status | export px (3 times) | preview px (3 times) | parity | max union MAD | note |
|---|---|---|---|---|---|---|
| ai-answer-rank | PASS | 291600 / 291512 / 291480 | 291600 / 291526 / 291446 | 1 | 0.92 |  |
| ai-chat-reveal | PASS | 164157 / 164007 / 163890 | 164160 / 164000 / 163867 | 1 | 1.36 |  |
| app-showcase | PASS | 518400 / 518139 / 516875 | 518400 / 518168 / 515948 | 1 | 1.48 |  |
| aurora-drift | WEAK | 518400 / 518400 / 518400 | 361208 / 438369 / 500831 | 0.732 | 15.49 | part of it looks different in the downloaded video (up to about 5% of the animation area differs from the preview). |
| avatar-group-hover | WEAK | 516454 / 517232 / 518327 | 516444 / 516809 / 518400 | 1 | 8.24 | part of it looks different in the downloaded video (up to about 5% of the animation area differs from the preview). |
| badge-pop | PASS | 518400 / 518386 / 518378 | 518400 / 518384 / 518380 | 1 | 1.03 |  |
| bar-chart-race | PASS | 518400 / 518093 / 517736 | 518400 / 518142 / 517846 | 1 | 1.94 |  |
| beat-accent | PASS | 518388 / 518297 / 518298 | 518400 / 518400 / 518372 | 1 | 3.1 |  |
| beat-freeze-cut | PASS | 480561 / 454651 / 423264 | 478590 / 454555 / 423834 | 0.995 | 1.45 |  |
| bottom-up-letters | PASS | 518400 / 518399 / 517862 | 518400 / 518400 / 517876 | 1 | 0.55 |  |
| camcorder-hud | PASS | 4566 / 4650 / 4784 | 4202 / 4029 / 4199 | 1 | 12.59 |  |
| camera-dolly-zoom | WEAK | 518368 / 518262 / 518267 | 516872 / 514293 / 515312 | 1 | 103.88 | part of it looks different in the downloaded video (up to about 55% of the animation area differs from the preview). |
| caret-swap | PASS | 518400 / 518344 / 518006 | 518400 / 518324 / 518268 | 1 | 3.65 |  |
| chat-message | PASS | 518381 / 518289 / 518267 | 518387 / 518363 / 518264 | 1 | 2.8 |  |
| chromatic-radial-split | PASS | 518367 / 329454 / 331223 | 518400 / 327498 / 333452 | 0.982 | 1.81 |  |
| cinematic-zoom | PASS | 518400 / 518400 / 518386 | 518400 / 518400 / 518400 | 1 | 2.2 |  |
| code-3d-extrude | PASS | 518189 / 517126 / 517228 | 518196 / 516949 / 517277 | 1 | 0.7 |  |
| code-diff | PASS | 491583 / 518287 / 517141 | 488944 / 518313 / 517300 | 0.995 | 1.38 |  |
| code-highlight | PASS | 491007 / 517396 / 517298 | 488700 / 517266 / 517122 | 0.995 | 1.57 |  |
| code-morph | PASS | 491673 / 517821 / 517867 | 488892 / 517881 / 517915 | 0.994 | 1.85 |  |
| code-scroll | WEAK | 491037 / 516113 / 515641 | 488406 / 516054 / 516330 | 0.995 | 6.48 | part of it looks different in the downloaded video (up to about 7% of the animation area differs from the preview). |
| code-shader-dissolve | PASS | 517988 / 507530 / 514327 | 517970 / 505100 / 517111 | 1 | 2.71 |  |
| code-slice-hero | WEAK | 518400 / 518400 / 518400 | 518400 / 518093 / 517494 | 1 | 18.9 | part of it looks different in the downloaded video (up to about 10% of the animation area differs from the preview). |
| code-snippet-apple-terminal-pro | PASS | 518400 / 518362 / 518134 | 518400 / 518368 / 518152 | 1 | 0.2 |  |
| code-typing | PASS | 491570 / 518122 / 518042 | 488918 / 518111 / 518102 | 0.994 | 0.83 |  |
| conic-progress-ring | WEAK | 4549 / 6224 / 6221 | 2364 / 2364 / 30332 | 0.145 | 163.98 | the downloaded video shows a different amount of the animation than the preview. |
| cross-warp-morph | PASS | 518400 / 518246 / 415676 | 518400 / 518400 / 507532 | 0.842 | 2.12 |  |
| cursor-drag-drop | WEAK | 237735 / 240755 / 237307 | 237747 / 237146 / 237210 | 0.987 | 10.43 | part of it looks different in the downloaded video (up to about 6% of the animation area differs from the preview). |
| cut-the-curve | PASS | 510430 / 0 / 0 | 475509 / 480785 / 0 | 0.951 | 6.06 |  |
| data-chart | PASS | 518400 / 516523 / 516396 | 518400 / 516573 / 516473 | 1 | 0.91 |  |
| decision-tree | PASS | 518400 / 517270 / 517227 | 518400 / 518400 / 517086 | 1 | 1.95 |  |
| domain-warp-dissolve | PASS | 433178 / 506635 / 517417 | 502654 / 511201 / 517766 | 0.885 | 2.89 |  |
| flash-through-white | PASS | 518298 / 517552 / 517483 | 518386 / 517698 / 517712 | 1 | 2.3 |  |
| flowchart | PASS | 518400 / 517274 / 517225 | 518400 / 517187 / 517086 | 1 | 0.4 |  |
| flowchart-vertical | PASS | 164160 / 164160 / 164160 | 164160 / 164160 / 164160 | 1 | 1.1 |  |
| gallery-tunnel | PASS | 518083 / 516296 / 510010 | 517985 / 516405 / 509842 | 1 | 0.46 |  |
| glitch | PASS | 517947 / 327398 / 326241 | 518400 / 326272 / 325946 | 0.999 | 1.75 |  |
| gooey-split | PASS | 518400 / 518400 / 518400 | 518400 / 518400 / 518400 | 1 | 1.8 |  |
| halftone-field | PASS | 517867 / 517005 / 516239 | 517517 / 517141 / 516252 | 1 | 4.27 |  |
| hw-arrow | WEAK | 193900 / 16077 / 512855 | 214597 / 19883 / 514912 | 0.796 | 10.68 | part of it looks different in the downloaded video (up to about 8% of the animation area differs from the preview). |
| hw-box-label | PASS | 518400 / 512072 / 230182 | 518400 / 499933 / 240565 | 0.957 | 1.57 |  |
| hw-frame | PASS | 450439 / 399887 / 404898 | 454392 / 398620 / 402391 | 0.998 | 0.72 |  |
| hw-path-text | WEAK | 955 / 4787 / 9005 | 779 / 3079 / 5720 | 0.731 | 128.81 | part of it looks different in the downloaded video (up to about 100% of the animation area differs from the preview). |
| hw-scribble-transition | PASS | 459527 / 305314 / 0 | 458951 / 304376 / 0 | 1 | 1.26 |  |
| hw-text-cloud | PASS | 1218 / 24952 / 24725 | 1292 / 25084 / 24883 | 0.954 | 4.39 |  |
| hw-title | WEAK | 6595 / 6676 / 6857 | 6253 / 6401 / 6669 | 0.35 | 126.07 | the downloaded video shows a different amount of the animation than the preview. |
| hw-write-title | PASS | 415 / 1143 / 1754 | 408 / 1138 / 1739 | 1 | 4.42 |  |
| icon-morph-beat | WEAK | 3127 / 2678 / 5718 | 18563 / 6539 / 6744 | 0.245 | 85 | the downloaded video shows a different amount of the animation than the preview. |
| input-feedback | PASS | 518400 / 518271 / 518197 | 518400 / 518268 / 518213 | 1 | 0.48 |  |
| instagram-follow | PASS | 10025 / 8711 / 8709 | 9911 / 8692 / 8800 | 1 | 5.15 |  |
| locked-nucleus-orbit | PASS | 513135 / 512925 / 513539 | 514626 / 513939 / 514623 | 1 | 1.36 |  |
| logo-outro | PASS | 518397 / 518333 / 518241 | 518390 / 518318 / 518194 | 1 | 1.89 |  |
| lower-third-bild | PASS | 25026 / 24578 / 24806 | 25163 / 24944 / 24950 | 1 | 4.81 |  |
| lt-accent-underline | PASS | 4652 / 4988 / 5178 | 4414 / 4562 / 4826 | 1 | 13.82 |  |
| lt-bold-block | PASS | 17696 / 17627 / 17821 | 17696 / 17623 / 17606 | 1 | 2.16 |  |
| lt-clean-bar | PASS | 12910 / 12855 / 12840 | 12911 / 12865 / 12854 | 1 | 1.43 |  |
| lt-color-block | PASS | 14521 / 14278 / 14522 | 14666 / 14280 / 14426 | 1 | 3.89 |  |
| lt-dark-card | PASS | 13069 / 13671 / 14057 | 13051 / 13533 / 13958 | 1 | 1.62 |  |
| lt-kicker-name | PASS | 6600 / 6960 / 7159 | 6613 / 6546 / 6870 | 1 | 13.6 |  |
| lt-mask-reveal | PASS | 3539 / 3681 / 3755 | 3341 / 3509 / 3601 | 1 | 20.11 |  |
| lt-neon-border | PASS | 46922 / 46028 / 45668 | 46278 / 45910 / 45532 | 1 | 1.21 |  |
| lt-side-rule | PASS | 3908 / 4420 / 4550 | 3755 / 3987 / 4241 | 1 | 14.19 |  |
| lt-soft-pill | PASS | 10239 / 10194 / 10190 | 10250 / 10196 / 10193 | 1 | 1.08 |  |
| lt-stack-bars | PASS | 9999 / 10357 / 10333 | 9977 / 9914 / 9900 | 1 | 3.34 |  |
| macos-notification | PASS | 9970 / 9736 / 9897 | 9939 / 9472 / 10160 | 1 | 5.38 |  |
| magnetic-cursor | WEAK | 31907 / 31550 / 31440 | 32358 / 31722 / 31532 | 1 | 30.38 | part of it looks different in the downloaded video (up to about 13% of the animation area differs from the preview). |
| matrix-decode | PASS | 518082 / 517600 / 515765 | 515484 / 517518 / 518203 | 0.999 | 1.53 |  |
| menu-morph | PASS | 518400 / 518336 / 518267 | 518400 / 518259 / 518214 | 1 | 1.35 |  |
| mg:0273f371-8c99-4d7f-b51e-096edd9d2188 (carried, not re-swept) | PASS | 518400 / 518400 / 518375 | 518400 / 518400 / 518400 | 1 | 0.97 |  |
| mg:0280ff3f-b1af-498b-9069-b849929f8df9 (carried, not re-swept) | PASS | 152883 / 152610 / 152782 | 153860 / 152614 / 152578 | 1 | 2.47 |  |
| mg:033ce93d-219c-4100-9b53-83adf2e19d39 (carried, not re-swept) | PASS | 518400 / 77255 / 433262 | 518400 / 81844 / 433944 | 0.984 | 4.57 |  |
| mg:0371e3ac-0449-4e8d-a5df-c758ccdbba44 (carried, not re-swept) | PASS | 518399 / 516351 / 516315 | 518400 / 516341 / 516310 | 1 | 1.74 |  |
| mg:03decebd-7066-4257-b21c-250151c5c8d2 (carried, not re-swept) | PASS | 221824 / 221814 / 214246 | 221811 / 221831 / 214625 | 1 | 2.69 |  |
| mg:05ae4e10-0bf7-4611-bd7e-135b9e2c8ee9 (carried, not re-swept) | PASS | 133139 / 132150 / 131331 | 134119 / 133109 / 130615 | 1 | 2.14 |  |
| mg:081855a7-161d-47fe-af5a-cd450e1cd8b5 | PASS | 518400 / 518154 / 517776 | 518400 / 518157 / 517802 | 1 | 1.3 |  |
| mg:08aeec62-dffe-4973-b1da-b9bddd492d63 (carried, not re-swept) | PASS | 5351 / 10183 / 10176 | 5386 / 10233 / 10209 | 1 | 18.95 |  |
| mg:0d0b9a79-bcc9-4c55-82f3-5a12a2a2a6ce (carried, not re-swept) | PASS | 185220 / 267086 / 342414 | 176468 / 234961 / 373394 | 0.892 | 4.02 |  |
| mg:0d6f793e-8501-479e-bd78-f75dc32fb0aa | WEAK | 4243 / 8307 / 13668 | 4017 / 7865 / 12512 | 1 | 22.16 | part of it looks different in the downloaded video (up to about 17% of the animation area differs from the preview). |
| mg:0f42b597-2b83-4e6c-9a7b-19f9b0b0ef98 (carried, not re-swept) | PASS | 518400 / 518400 / 516571 | 518400 / 518400 / 518152 | 1 | 1.01 |  |
| mg:10d5638b-dc0f-4362-8cf8-f6bb14340331 | PASS | 42825 / 42588 / 42431 | 43126 / 42932 / 42790 | 1 | 7.78 |  |
| mg:14209866-efb6-4b54-bead-d8927d9bdf75 | PASS | 148796 / 146522 / 146285 | 150377 / 150258 / 148353 | 1 | 3.56 |  |
| mg:145263b5-d513-4612-80fd-db56effa77f8 (carried, not re-swept) | PASS | 518400 / 518341 / 517530 | 518400 / 518310 / 518075 | 1 | 1.83 |  |
| mg:17a91a44-4a0d-42c3-a0fa-f9a7d0613fe5 | WEAK | 21509 / 76395 / 93763 | 21537 / 74860 / 92294 | 1 | 8.53 | part of it looks different in the downloaded video (up to about 7% of the animation area differs from the preview). |
| mg:19f4b9ff-8768-4c87-8e94-a5e5a9569cd7 (carried, not re-swept) | PASS | 518400 / 518295 / 517899 | 518400 / 518288 / 518094 | 1 | 6.97 |  |
| mg:1a4cd0c3-ba36-4457-8428-49e57c61292f | PASS | 518400 / 517598 / 517023 | 518400 / 517587 / 517028 | 1 | 3.03 |  |
| mg:1afea496-4002-4a6e-9a22-2e8da948f086 (carried, not re-swept) | PASS | 518400 / 518351 / 518128 | 518324 / 518201 / 518149 | 1 | 3.38 |  |
| mg:1b06459e-b43f-4a46-9e0f-dd3f67202373 | PASS | 129288 / 129120 / 129218 | 130140 / 129127 / 129183 | 1 | 0.58 |  |
| mg:1b401c0b-0bd3-47e0-a64f-93f470e2fb6c (carried, not re-swept) | PASS | 517642 / 518263 / 518337 | 517699 / 518332 / 518399 | 1 | 1.15 |  |
| mg:1bdbddfd-60bc-4fb3-ab57-c8a6427777ae (carried, not re-swept) | PASS | 6320 / 8303 / 0 | 6320 / 8189 / 0 | 1 | 6.3 |  |
| mg:1c49b2f1-3dce-4953-afd1-674ae0a285e8 (carried, not re-swept) | PASS | 516355 / 516250 / 517570 | 516223 / 516170 / 518124 | 1 | 1.21 |  |
| mg:1d52fd05-95dc-4cee-b7ea-4ffff59b6f2d (carried, not re-swept) | PASS | 518400 / 518400 / 518400 | 518400 / 518400 / 518400 | 1 | 2.32 |  |
| mg:1ed40a68-6303-427a-94f9-5197a0af7869 (carried, not re-swept) | PASS | 195846 / 191882 / 191757 | 195042 / 190167 / 189994 | 1 | 2.07 |  |
| mg:200c97a4-3958-4074-ba27-1080eb91a5ce | PASS | 518400 / 505701 / 491638 | 518400 / 504516 / 492410 | 0.992 | 3.17 |  |
| mg:2063446e-f68f-4284-ae99-aefd13bd4824 | PASS | 518400 / 518268 / 518096 | 518400 / 518299 / 518194 | 1 | 1.57 |  |
| mg:207da43b-d3e8-4f05-81b9-25fbe97c50f4 (carried, not re-swept) | PASS | 515895 / 514984 / 514932 | 515210 / 514899 / 514989 | 1 | 1.4 |  |
| mg:23f4a551-32fa-4cf7-ae35-abaa9c3d093c | PASS | 2098 / 5020 / 7755 | 2153 / 5309 / 8226 | 1 | 19.22 |  |
| mg:243aa8dd-9cd9-41ac-8972-05d2e505f036 (carried, not re-swept) | PASS | 518400 / 518216 / 516339 | 518400 / 518180 / 516318 | 1 | 1.33 |  |
| mg:264faf42-2010-4812-94c6-b3c389204815 (carried, not re-swept) | PASS | 518400 / 518400 / 518400 | 518400 / 518400 / 518400 | 1 | 2.29 |  |
| mg:26c175c6-f05d-4370-913a-c63b15b05314 (carried, not re-swept) | PASS | 514543 / 514450 / 517940 | 514554 / 514436 / 518400 | 1 | 1.13 |  |
| mg:2995a5a5-7240-4c9a-8528-c167b8dce239 | PASS | 180962 / 182820 / 182333 | 181239 / 183669 / 182369 | 1 | 3.54 |  |
| mg:29c9bddc-0e29-4665-bc2a-bf966aeaac6b (carried, not re-swept) | PASS | 518400 / 518400 / 516693 | 518400 / 518400 / 515710 | 1 | 0.68 |  |
| mg:2b8c54b0-3429-481b-8dcd-dbbe3acd8f03 | WEAK | 16006 / 114468 / 122976 | 14966 / 112701 / 122585 | 1 | 16.96 | part of it looks different in the downloaded video (up to about 20% of the animation area differs from the preview). |
| mg:2c38ab81-0d44-485f-9981-a3e36ef785b6 (carried, not re-swept) | PASS | 518400 / 518400 / 518400 | 518400 / 518400 / 518400 | 1 | 1.43 |  |
| mg:2e4c55aa-3c66-49b9-9b24-bd85d03e58a4 (carried, not re-swept) | PASS | 429599 / 425209 / 426373 | 429219 / 424929 / 426253 | 1 | 1.18 |  |
| mg:30ff329c-f4cc-49cf-afae-8c98299039f5 (carried, not re-swept) | PASS | 13116 / 22880 / 32323 | 11421 / 20704 / 27404 | 0.995 | 6.94 |  |
| mg:323a20f6-e2d2-4efb-8053-ec3e315fc6ec (carried, not re-swept) | PASS | 392486 / 445535 / 508758 | 424065 / 484031 / 514002 | 0.916 | 5.6 |  |
| mg:32da30ba-83e3-43df-94f6-0f62e996a815 (carried, not re-swept) | PASS | 517373 / 516593 / 515710 | 517377 / 516531 / 515348 | 1 | 1.02 |  |
| mg:33e13fa9-76d1-4483-94dc-e3f1217c0f1f (carried, not re-swept) | PASS | 518400 / 518400 / 518359 | 518400 / 518400 / 518400 | 1 | 1.44 |  |
| mg:34151422-9674-4a31-a2a7-ade3932e0aef | PASS | 518400 / 517634 / 517137 | 518400 / 517833 / 517273 | 1 | 1.46 |  |
| mg:347681ff-bc76-452c-814b-4e82d4e5d255 (carried, not re-swept) | PASS | 518400 / 517326 / 518400 | 518400 / 518148 / 518400 | 1 | 0.99 |  |
| mg:3515f6e1-019d-408d-9396-59cdea42abb1 (carried, not re-swept) | PASS | 428343 / 427274 / 427709 | 431364 / 429939 / 430654 | 1 | 0.68 |  |
| mg:3554d937-05c5-4ffb-835d-aa8db1a48ace | WEAK | 351968 / 351924 / 352666 | 397098 / 398015 / 399690 | 0.874 | 36.63 | part of it looks different in the downloaded video (up to about 18% of the animation area differs from the preview). |
| mg:364c0562-4e3a-4ca6-8f1a-7be3f582d73c (carried, not re-swept) | PASS | 518400 / 53335 / 512676 | 518400 / 46172 / 512401 | 0.982 | 8.31 |  |
| mg:366dffd3-b6f4-4e47-a05c-37921e5b2852 (carried, not re-swept) | PASS | 518400 / 518339 / 518182 | 518400 / 518339 / 518248 | 1 | 5.38 |  |
| mg:388494bf-f1c7-4031-add5-0bb27c2f0b4a (carried, not re-swept) | PASS | 518400 / 518400 / 518400 | 518400 / 518400 / 518400 | 1 | 3.33 |  |
| mg:38bd86e5-2f30-46f7-ade8-1a9711220f0d (carried, not re-swept) | PASS | 518400 / 515365 / 514861 | 518400 / 515143 / 514874 | 1 | 5.01 |  |
| mg:3cc81aaa-2429-4be0-acc1-5e39dd946836 (carried, not re-swept) | PASS | 518400 / 518400 / 517434 | 518400 / 518400 / 517282 | 1 | 1.03 |  |
| mg:3ce620cb-4199-45cc-984a-6cefe31727c2 (carried, not re-swept) | PASS | 518400 / 511689 / 516828 | 518400 / 511727 / 517221 | 1 | 4.49 |  |
| mg:3dde3474-65a5-4e46-b8f4-9717bc3fbf21 (carried, not re-swept) | PASS | 6636 / 11859 / 11926 | 6732 / 11791 / 11790 | 1 | 12.56 |  |
| mg:3e399f3e-d0f3-4bfd-a4e7-304f32d0dfd9 (carried, not re-swept) | PASS | 518400 / 516817 / 516750 | 518400 / 517029 / 516966 | 1 | 1.73 |  |
| mg:3f1510e3-5908-46ac-87f4-1714a57671f0 (carried, not re-swept) | PASS | 518400 / 516648 / 515573 | 518400 / 516810 / 516106 | 1 | 1.16 |  |
| mg:408fe497-5d7c-4301-b0dc-008fa2a0fcf2 (carried, not re-swept) | PASS | 518400 / 518199 / 477761 | 518400 / 518312 / 490863 | 0.97 | 5.54 |  |
| mg:4103210c-e3ee-4589-8626-307036bc61a3 (carried, not re-swept) | PASS | 518400 / 518400 / 518400 | 518400 / 518400 / 518400 | 1 | 0.77 |  |
| mg:4109203d-775b-4a3c-8f35-7f5a53e1a7b6 (carried, not re-swept) | PASS | 518400 / 517367 / 516405 | 518400 / 517523 / 516014 | 1 | 1.54 |  |
| mg:435ca688-a7aa-4b5a-ac7b-d6994b2cbe36 (carried, not re-swept) | PASS | 28420 / 27636 / 27731 | 28555 / 27816 / 27931 | 1 | 5.71 |  |
| mg:442ab610-d550-44e7-901a-aa5d23fef8a9 | PASS | 332953 / 332789 / 332592 | 332952 / 332787 / 332739 | 1 | 0.57 |  |
| mg:4444d0ce-ac02-4831-ad25-dd90b6aea350 (carried, not re-swept) | PASS | 518370 / 518246 / 518167 | 518343 / 518250 / 518036 | 1 | 1.6 |  |
| mg:452d340f-f4f4-4747-bec6-018cf639d10e (carried, not re-swept) | PASS | 518400 / 66277 / 514475 | 518400 / 65040 / 513184 | 1 | 5.13 |  |
| mg:476fed54-d5de-4a5d-85ce-b9c12dc15abb | PASS | 4343 / 5647 / 5643 | 4235 / 5577 / 5564 | 1 | 6.36 |  |
| mg:4792b7a4-126f-48ac-9a0c-7dfcd9a2891b (carried, not re-swept) | PASS | 430142 / 430142 / 429175 | 430144 / 430144 / 429010 | 1 | 1.03 |  |
| mg:47caa17c-0e24-4447-b549-766163e8efe0 (carried, not re-swept) | PASS | 160207 / 162435 / 162402 | 160216 / 162411 / 162380 | 1 | 1.68 |  |
| mg:49756343-72e4-48aa-8a3d-cc66975d3435 | PASS | 228104 / 250384 / 250780 | 230146 / 251092 / 251817 | 1 | 8.18 |  |
| mg:49e0b581-862b-42fc-bb6b-a17d0c3d1668 (carried, not re-swept) | PASS | 518400 / 518283 / 518123 | 518400 / 518281 / 518117 | 1 | 5.6 |  |
| mg:4a1c2bc0-9798-4ef4-bbf9-0517cc5ca787 (carried, not re-swept) | PASS | 399324 / 513122 / 518043 | 391934 / 513935 / 518159 | 0.988 | 2.19 |  |
| mg:4de08f53-df3a-47ed-bd45-e541386b27fa (carried, not re-swept) | PASS | 422827 / 360380 / 517232 | 380245 / 329717 / 516627 | 0.925 | 1.64 |  |
| mg:4dfa6822-7089-4908-a4e5-3e4d5720f2df (carried, not re-swept) | PASS | 3293 / 3300 / 3329 | 3256 / 3297 / 3314 | 1 | 6.04 |  |
| mg:5293af51-b9e1-4dab-88b9-d9a49b1dbf3a | PASS | 518400 / 518290 / 518130 | 518400 / 518259 / 518163 | 1 | 1.61 |  |
| mg:53dd0f34-fa25-4999-b317-5122f11d258c | WEAK | 13796 / 77125 / 79221 | 12978 / 73522 / 76412 | 1 | 26.27 | part of it looks different in the downloaded video (up to about 40% of the animation area differs from the preview). |
| mg:588b4fb1-6178-4e49-a8f9-42e947c0e4fc (carried, not re-swept) | PASS | 518400 / 518343 / 517917 | 518400 / 518330 / 517842 | 1 | 6.11 |  |
| mg:58b32a8f-8d9e-4521-85d6-277dfb37fd68 (carried, not re-swept) | PASS | 2867 / 3096 / 6665 | 2894 / 3016 / 6574 | 1 | 26.15 |  |
| mg:5957f338-1913-4571-8f5d-07304f691bec (carried, not re-swept) | PASS | 518400 / 518399 / 518358 | 518400 / 518400 / 518383 | 1 | 6.48 |  |
| mg:597bbdd4-06bf-4a2e-a064-76a72e303382 (carried, not re-swept) | PASS | 518400 / 518250 / 516144 | 518400 / 518079 / 516240 | 1 | 1.1 |  |
| mg:5a14be9d-3155-4519-b2c3-0974ee1e7006 (carried, not re-swept) | PASS | 2339 / 2335 / 2365 | 2232 / 2219 / 2236 | 1 | 18.47 |  |
| mg:5a3d3074-e947-454c-be17-61763d195186 (carried, not re-swept) | PASS | 518400 / 518197 / 517847 | 518400 / 518261 / 517878 | 1 | 4.69 |  |
| mg:5e015143-44fa-4cc4-bb04-f692e011a1ee (carried, not re-swept) | PASS | 517471 / 515783 / 515720 | 516930 / 515778 / 515694 | 1 | 1.15 |  |
| mg:5e58a6dd-e2f0-49bd-8377-9dd352bd2aac (carried, not re-swept) | PASS | 518400 / 518053 / 517330 | 518400 / 517897 / 517344 | 1 | 2.27 |  |
| mg:614fbd3c-90b1-4e2b-b52d-e78876757b4b | WEAK | 75632 / 75638 / 75638 | 75634 / 75634 / 75634 | 1 | 5.25 | part of it looks different in the downloaded video (up to about 7% of the animation area differs from the preview). |
| mg:61b838f2-a46c-4118-91e4-1c2d61e5b184 (carried, not re-swept) | PASS | 95239 / 86374 / 68366 | 96549 / 87662 / 69246 | 0.999 | 1.52 |  |
| mg:62cceb8b-a33f-45b0-a5ff-2a2be3fe2107 (carried, not re-swept) | PASS | 54757 / 69708 / 69653 | 55076 / 69759 / 70048 | 1 | 3.98 |  |
| mg:630caca9-93c5-459c-bae6-6c0bd0338124 | PASS | 518399 / 518346 / 518236 | 518400 / 518396 / 518285 | 1 | 4.22 |  |
| mg:63ea06e3-3c00-4a22-920d-5b7e8df2b21b | PASS | 98637 / 98168 / 97697 | 98314 / 98026 / 97213 | 1 | 7.03 |  |
| mg:6439d0c9-4297-4d3c-9b07-3132668de166 (carried, not re-swept) | PASS | 518400 / 518385 / 518112 | 518400 / 518381 / 518139 | 1 | 1.36 |  |
| mg:64a9ecbd-cf02-434f-8a36-f2567d061b18 (carried, not re-swept) | PASS | 53309 / 58707 / 60086 | 53242 / 58384 / 59622 | 1 | 4.39 |  |
| mg:659cd252-7419-45d5-bbf1-3f6253f12811 (carried, not re-swept) | PASS | 0 / 10172 / 0 | 0 / 9785 / 0 | 1 | 9.11 |  |
| mg:6cb35207-77ab-4538-8b60-9fe32f493460 (carried, not re-swept) | PASS | 518400 / 515478 / 517387 | 518400 / 515521 / 517804 | 1 | 1.2 |  |
| mg:6cdf1268-c279-4c5d-a540-3f59501fbe0d (carried, not re-swept) | PASS | 518400 / 518174 / 516844 | 518400 / 518083 / 514867 | 1 | 4.12 |  |
| mg:6ce4db2a-66d0-4c28-b869-6227800d8fa9 (carried, not re-swept) | PASS | 518400 / 518196 / 518122 | 518400 / 518296 / 518221 | 1 | 6.56 |  |
| mg:6d14754c-1e8a-4920-85ff-953203b42afe (carried, not re-swept) | PASS | 518400 / 518400 / 518400 | 518400 / 518400 / 518400 | 1 | 1.38 |  |
| mg:6d5ae7e6-e458-40ef-8633-383bfc0e8279 (carried, not re-swept) | PASS | 518400 / 518259 / 518026 | 518400 / 518206 / 518131 | 1 | 1.53 |  |
| mg:6d784a29-b0d8-4228-8489-b0f75bf34c0e (carried, not re-swept) | PASS | 501482 / 496075 / 498419 | 500403 / 495922 / 479369 | 0.978 | 3.5 |  |
| mg:6e2cda87-034d-4a76-8fd5-1f0bea0d6b00 (carried, not re-swept) | PASS | 518399 / 516333 / 518186 | 518400 / 516331 / 518187 | 1 | 0.94 |  |
| mg:6f06cbe0-4bd3-4382-91cd-e8d6c01a155a (carried, not re-swept) | PASS | 233820 / 232972 / 232781 | 233820 / 233097 / 232839 | 1 | 1.53 |  |
| mg:6fba5c4c-4003-41c3-b1ea-3482b1214293 | WEAK | 518400 / 517572 / 517481 | 518400 / 518253 / 518192 | 1 | 8.39 | part of it looks different in the downloaded video (up to about 10% of the animation area differs from the preview). |
| mg:73711b77-044d-46c6-944b-007e145e9f81 (carried, not re-swept) | PASS | 518011 / 515705 / 515590 | 517943 / 515482 / 515955 | 1 | 2.04 |  |
| mg:74444c9b-b846-496e-a5d9-e8e1c5887b95 (carried, not re-swept) | PASS | 514961 / 514751 / 518127 | 514822 / 514662 / 518228 | 1 | 1.07 |  |
| mg:751adbfe-0a1d-4d9d-97d5-21d050c75442 | WEAK | 70158 / 92411 / 91236 | 68019 / 90833 / 89908 | 1 | 10.17 | part of it looks different in the downloaded video (up to about 10% of the animation area differs from the preview). |
| mg:75dae426-6c04-4ffd-9de5-9a4c5959d87c (carried, not re-swept) | PASS | 518400 / 518264 / 517017 | 518400 / 518327 / 516382 | 1 | 7.11 |  |
| mg:76002b44-e277-4db9-80ca-a5c9e0cb15f3 (carried, not re-swept) | PASS | 518374 / 471805 / 412491 | 518311 / 471836 / 518143 | 0.81 | 3.51 |  |
| mg:77c25412-0768-4c6f-a56d-3d78b5481ff0 | WEAK | 513255 / 518400 / 518400 | 512826 / 518400 / 518400 | 0.995 | 7.74 | part of it looks different in the downloaded video (up to about 12% of the animation area differs from the preview). |
| mg:798fa1a8-771d-4c97-b900-8a9004266304 (carried, not re-swept) | PASS | 518400 / 516689 / 516618 | 518400 / 516679 / 516592 | 1 | 0.85 |  |
| mg:79b030e8-cd48-4065-8beb-4cd3644ab9fe (carried, not re-swept) | PASS | 429554 / 429551 / 429550 | 429210 / 429210 / 429210 | 1 | 0.79 |  |
| mg:7c576ae9-ee31-4727-ad3b-b71891bc3e21 (carried, not re-swept) | PASS | 518400 / 518347 / 518151 | 518400 / 518326 / 518099 | 1 | 1.36 |  |
| mg:7c8eb54a-f237-4334-b6ba-c55421c3d35a (carried, not re-swept) | PASS | 241683 / 240324 / 240142 | 242131 / 239323 / 239615 | 1 | 2.8 |  |
| mg:7d205758-dac2-4df5-9735-7ad781d792af | PASS | 518400 / 518304 / 518138 | 518400 / 518317 / 518146 | 1 | 2.01 |  |
| mg:7e255237-89e4-40c7-b7f2-bc9c6acfb934 (carried, not re-swept) | PASS | 518400 / 518186 / 517361 | 518400 / 518245 / 517644 | 1 | 1.46 |  |
| mg:7e87da3a-f175-4c83-bf8b-e59e4ba24269 (carried, not re-swept) | PASS | 518400 / 518400 / 515319 | 518400 / 518400 / 517793 | 1 | 1.41 |  |
| mg:7e9f53fa-3036-47a6-a27f-48acf2e49e48 (carried, not re-swept) | PASS | 518400 / 518326 / 517788 | 518400 / 518298 / 517868 | 1 | 1.05 |  |
| mg:7ec411f4-9c96-49b5-86b1-1685a81b7d82 | PASS | 518400 / 518326 / 515732 | 518400 / 518400 / 517581 | 1 | 7.69 |  |
| mg:7ef378f4-bbee-4529-8e79-30d5591e3017 (carried, not re-swept) | PASS | 518400 / 518143 / 517756 | 518400 / 518153 / 517819 | 1 | 0.5 |  |
| mg:7f1570f1-c211-4143-b15d-76849729d786 (carried, not re-swept) | PASS | 487680 / 518390 / 518385 | 487680 / 518385 / 518374 | 1 | 0.16 |  |
| mg:7fa3108f-346f-42ba-b707-b15e8282fe6e (carried, not re-swept) | PASS | 210759 / 221838 / 221201 | 211321 / 221798 / 221515 | 1 | 2.51 |  |
| mg:82876903-b57c-44dd-95cf-e5482749b399 (carried, not re-swept) | PASS | 518400 / 518249 / 518254 | 518400 / 518305 / 518230 | 1 | 2.61 |  |
| mg:82a91144-3342-4599-8fc0-a0b02f5d3933 (carried, not re-swept) | PASS | 518400 / 518000 / 518237 | 518400 / 518400 / 518360 | 1 | 1.22 |  |
| mg:82cf935e-d02a-496b-bad3-12a3876328a9 | PASS | 518400 / 518400 / 518400 | 518400 / 518400 / 518400 | 1 | 2.32 |  |
| mg:8303fddb-dba0-474b-a1cc-58f40728482b | PASS | 390133 / 384821 / 383813 | 390196 / 384769 / 382943 | 1 | 1.09 |  |
| mg:83a77388-8670-4df0-bd5e-b4e3b59c92ce (carried, not re-swept) | PASS | 430143 / 429816 / 429561 | 430144 / 429884 / 429695 | 1 | 0.55 |  |
| mg:847102e7-ec7f-4c4c-ad8a-f015f5b31fc7 (carried, not re-swept) | PASS | 518400 / 518246 / 518193 | 518400 / 518400 / 518381 | 1 | 1.1 |  |
| mg:847b9656-7989-42c6-ab6a-87a8efe0a20a (carried, not re-swept) | PASS | 518400 / 518388 / 518137 | 518400 / 518382 / 518068 | 1 | 0.77 |  |
| mg:85d7e708-1806-4f49-9bf2-f6e078f54129 (carried, not re-swept) | PASS | 518400 / 518254 / 516542 | 518400 / 518400 / 515703 | 1 | 1.41 |  |
| mg:86b95e5b-18d1-4074-9dbc-22229237a8ee (carried, not re-swept) | PASS | 518382 / 484861 / 485675 | 518398 / 470404 / 479701 | 0.982 | 2.55 |  |
| mg:8744f05e-4976-4430-a14e-85a167301c14 (carried, not re-swept) | PASS | 18372 / 18187 / 18348 | 18392 / 18210 / 18273 | 1 | 6.7 |  |
| mg:874f586e-280e-4ea1-b224-a2213ca3c25e | WEAK | 5572 / 7186 / 11224 | 2584 / 7039 / 11131 | 0.463 | 57.16 | the downloaded video shows a different amount of the animation than the preview. |
| mg:8833541d-1d2a-4281-bec2-9139e3d9c6aa (carried, not re-swept) | PASS | 75548 / 74065 / 71433 | 70198 / 68886 / 66864 | 0.987 | 1.97 |  |
| mg:893c85e4-940f-4cbc-b0fc-2db3a2f48392 (carried, not re-swept) | PASS | 518400 / 518114 / 517597 | 518400 / 517970 / 517576 | 1 | 1.75 |  |
| mg:8963b40a-b5b0-4076-8831-e1e227a9a777 (carried, not re-swept) | PASS | 14298 / 14312 / 13911 | 14278 / 14289 / 13900 | 1 | 4.9 |  |
| mg:8a36f4ee-a5b8-435e-bfad-bd8e91820c9e | PASS | 518400 / 517438 / 517154 | 518400 / 517881 / 517637 | 1 | 1.47 |  |
| mg:8aedc1d6-c5c8-44f0-9f3d-9ed78fd55f69 (carried, not re-swept) | PASS | 518400 / 518400 / 518400 | 518400 / 518400 / 518400 | 1 | 1.33 |  |
| mg:8f195239-642e-44fa-aa03-7de513e56ab4 (carried, not re-swept) | PASS | 193318 / 190445 / 190366 | 193942 / 191270 / 189942 | 1 | 1.14 |  |
| mg:924424d1-3f6d-4693-819c-c0cfae1aaf11 (carried, not re-swept) | PASS | 409052 / 491097 / 517896 | 391332 / 489830 / 517528 | 0.922 | 4.39 |  |
| mg:924f80bf-9391-405e-8307-7a9bd628e208 (carried, not re-swept) | PASS | 460800 / 460358 / 460088 | 460800 / 460504 / 460302 | 1 | 2.44 |  |
| mg:97d3b441-1916-48bc-a11c-9af4ff6fb0be (carried, not re-swept) | PASS | 516232 / 515984 / 518108 | 516148 / 515929 / 518400 | 1 | 0.91 |  |
| mg:988db173-b9f1-484e-bbed-9e33c238ff4a | WEAK | 11588 / 31201 / 33674 | 11290 / 30167 / 33169 | 1 | 21.52 | part of it looks different in the downloaded video (up to about 32% of the animation area differs from the preview). |
| mg:99e8292a-f939-469e-82c8-3ff5334ae41b (carried, not re-swept) | PASS | 125280 / 156600 / 84215 | 124740 / 156324 / 84330 | 1 | 0.42 |  |
| mg:9b186c75-5a70-429d-bcfb-a09805172ef9 (carried, not re-swept) | PASS | 517374 / 516521 / 516485 | 516569 / 516508 / 516482 | 1 | 1.14 |  |
| mg:9be0ad20-a161-485b-854f-2695a8710123 | WEAK | 20253 / 20215 / 20164 | 20253 / 20187 / 20096 | 1 | 4.95 | part of it looks different in the downloaded video (up to about 4% of the animation area differs from the preview). |
| mg:9c22e1ef-0735-46a9-9e63-c4f276aa6592 (carried, not re-swept) | PASS | 421317 / 444600 / 509491 | 409697 / 466664 / 511933 | 0.957 | 4.89 |  |
| mg:9c9d88f8-9123-4a5a-8236-cbeca6925318 (carried, not re-swept) | PASS | 518400 / 516936 / 517040 | 518400 / 516936 / 516706 | 1 | 1.74 |  |
| mg:9d11fc67-dc78-4d78-b797-f0d76c816858 (carried, not re-swept) | PASS | 473636 / 473525 / 473325 | 473624 / 473487 / 473372 | 1 | 0.83 |  |
| mg:9e4ffbcc-ec05-4a3b-b54f-0ffe7f571efd (carried, not re-swept) | PASS | 518400 / 518400 / 423157 | 518400 / 518400 / 464009 | 0.929 | 1.29 |  |
| mg:9e649199-8bda-434b-a208-862e88829668 | PASS | 518400 / 518090 / 516236 | 518400 / 518040 / 515278 | 1 | 1.79 |  |
| mg:9f4d7811-0ee5-4b92-b8cb-35e980edf8ac | PASS | 416988 / 513218 / 515885 | 414149 / 512024 / 515441 | 1 | 1.83 |  |
| mg:a2abdfc4-c794-4224-b89a-07c0f4009129 | WEAK | 518314 / 517655 / 517514 | 518400 / 517878 / 517601 | 1 | 6.8 | part of it looks different in the downloaded video (up to about 5% of the animation area differs from the preview). |
| mg:a456f6df-9683-4ff9-b4be-d80208b92d16 (carried, not re-swept) | PASS | 518400 / 518400 / 518400 | 518400 / 518400 / 518400 | 1 | 1.07 |  |
| mg:a6e86e59-c544-4ee5-8c49-e8bfed68712b | PASS | 518400 / 518400 / 518400 | 518400 / 518400 / 518400 | 1 | 3.24 |  |
| mg:a73aa354-9e8c-459a-a94a-78b0547d9a67 | WEAK | 518400 / 455941 / 463332 | 518400 / 420092 / 434408 | 0.954 | 9.02 | part of it looks different in the downloaded video (up to about 6% of the animation area differs from the preview). |
| mg:a75ac7ba-db04-4266-93b9-9ebd0614dc06 (carried, not re-swept) | PASS | 417602 / 326267 / 483966 | 380210 / 299795 / 484069 | 0.931 | 1.89 |  |
| mg:a7b5e885-25ae-4970-9d5e-d451e9d8da7a (carried, not re-swept) | PASS | 518400 / 517150 / 517123 | 518400 / 517139 / 517123 | 1 | 0.88 |  |
| mg:a8881761-23dc-4cb7-ac6e-11aa29aa6df7 (carried, not re-swept) | PASS | 182384 / 182081 / 179053 | 182400 / 182145 / 178173 | 1 | 1.75 |  |
| mg:a9f9348f-eb15-4064-b5d8-f164dd82cb9b | WEAK | 518400 / 411641 / 402841 | 518400 / 461611 / 441863 | 0.91 | 11.29 | part of it looks different in the downloaded video (up to about 12% of the animation area differs from the preview). |
| mg:aa69b6e7-ef97-4baf-8594-c614d4d12117 | WEAK | 15215 / 33179 / 55675 | 15058 / 32111 / 55403 | 0.988 | 11.93 | part of it looks different in the downloaded video (up to about 3% of the animation area differs from the preview). |
| mg:ab423e37-dbc8-4e05-944a-8f0a1895332e (carried, not re-swept) | PASS | 7618 / 13672 / 18998 | 7612 / 13660 / 18981 | 1 | 1.41 |  |
| mg:afe39099-fba4-4b59-ad48-31a2bf55bc61 | PASS | 9060 / 10387 / 9812 | 8580 / 9722 / 9698 | 1 | 17.41 |  |
| mg:b0e7ccf7-d84c-4baf-aca4-678d3ad4b11e (carried, not re-swept) | PASS | 211429 / 210541 / 210465 | 211450 / 210545 / 210457 | 1 | 1.25 |  |
| mg:b18138db-db81-4e97-8eec-30e69ca071b3 (carried, not re-swept) | PASS | 518400 / 518173 / 515925 | 518400 / 518377 / 515780 | 1 | 1.17 |  |
| mg:b30d07d4-30ba-4db6-8970-093b1cfcecf7 | WEAK | 5053 / 15273 / 23614 | 5349 / 16584 / 26218 | 1 | 51 | part of it looks different in the downloaded video (up to about 45% of the animation area differs from the preview). |
| mg:b5cb1e75-4e94-4f37-b5c6-4c309320b2bd (carried, not re-swept) | PASS | 518400 / 518252 / 516390 | 518400 / 518268 / 518070 | 1 | 6.18 |  |
| mg:b6ed6fcb-f11c-4209-8f45-9217ccb9d03c (carried, not re-swept) | PASS | 27687 / 26824 / 27468 | 27748 / 26749 / 27501 | 1 | 3.53 |  |
| mg:b820ad1e-f2e5-4a49-93de-28add26db506 (carried, not re-swept) | PASS | 16144 / 16135 / 16090 | 16102 / 16071 / 16070 | 1 | 3.38 |  |
| mg:b90365b4-68f6-4de6-9d79-96f6bb9f90e4 (carried, not re-swept) | PASS | 518215 / 514195 / 513544 | 518354 / 514014 / 513192 | 1 | 2.43 |  |
| mg:bbab918f-c597-4b24-a39e-db2641ae84d3 | PASS | 518318 / 517912 / 517823 | 518400 / 518073 / 517932 | 1 | 0.35 |  |
| mg:bf565cad-9797-470c-909a-e91e5f5ba0a8 (carried, not re-swept) | PASS | 36317 / 36103 / 36004 | 36014 / 36059 / 35989 | 1 | 3.42 |  |
| mg:c1d4287a-a6b4-4710-a1dd-bc6420554923 | PASS | 518400 / 518264 / 517585 | 518400 / 518245 / 518079 | 1 | 3.4 |  |
| mg:c206d9e8-7cc6-428f-a030-65f5758641a5 (carried, not re-swept) | PASS | 171528 / 315578 / 473787 | 160525 / 293532 / 453207 | 0.97 | 1.48 |  |
| mg:c430c730-8ff2-4a4b-86af-230563431c49 (carried, not re-swept) | PASS | 518400 / 517033 / 517011 | 518400 / 516990 / 516960 | 1 | 0.82 |  |
| mg:c480c5c8-9812-49ab-a04b-1dfef0405aa8 (carried, not re-swept) | PASS | 168148 / 167929 / 166068 | 168174 / 165898 / 164945 | 1 | 2.63 |  |
| mg:c63df7ef-fc63-491b-ae4b-30a34d88d8ae (carried, not re-swept) | PASS | 518400 / 516570 / 516532 | 518400 / 516569 / 516529 | 1 | 0.81 |  |
| mg:c6508fa2-0507-45af-b0a4-9859f49fec0d | WEAK | 518273 / 437431 / 435479 | 518400 / 435914 / 432828 | 0.987 | 6.08 | part of it looks different in the downloaded video (up to about 4% of the animation area differs from the preview). |
| mg:c70deeb4-4dbd-4b99-b755-ef391932da88 | PASS | 518400 / 517896 / 517760 | 518400 / 518035 / 517814 | 1 | 1.57 |  |
| mg:c77f1306-07a0-400c-aa05-303538c87ea0 (carried, not re-swept) | PASS | 518400 / 518367 / 518015 | 518400 / 518367 / 518305 | 1 | 1.77 |  |
| mg:c8675840-2115-4060-be44-0d6be2fc8827 | PASS | 518400 / 518400 / 518400 | 518400 / 518400 / 518400 | 1 | 1.88 |  |
| mg:c987c3d3-e85b-40cf-adca-44ca22b6215a (carried, not re-swept) | PASS | 19182 / 20187 / 20844 | 19156 / 20295 / 20828 | 1 | 6.28 |  |
| mg:ca1b1b60-d036-4dfb-a02c-1b511a45a27f | PASS | 518400 / 518271 / 517220 | 518400 / 518244 / 517252 | 1 | 1.81 |  |
| mg:ca391141-ac35-4672-a2ab-90980ddae765 (carried, not re-swept) | PASS | 518400 / 518400 / 518400 | 518400 / 518400 / 518400 | 1 | 1.13 |  |
| mg:cc793049-2b5e-4e06-b952-9834524bb169 (carried, not re-swept) | PASS | 13309 / 17305 / 17535 | 12964 / 16746 / 17022 | 1 | 5.49 |  |
| mg:ccbf5be2-d5a7-45f5-835a-016ad845cc33 | WEAK | 191542 / 190497 / 190531 | 191513 / 190937 / 190114 | 1 | 96.24 | part of it looks different in the downloaded video (up to about 47% of the animation area differs from the preview). |
| mg:ce7beafd-29bf-45cd-aa55-4e51346bfef6 (carried, not re-swept) | PASS | 367825 / 447273 / 516655 | 402300 / 486861 / 517999 | 0.916 | 5.34 |  |
| mg:d03ead86-a81b-4638-98d3-2fae21c1715b (carried, not re-swept) | PASS | 518400 / 21866 / 492388 | 518400 / 18822 / 497910 | 0.989 | 10.3 |  |
| mg:d2154a1c-35fa-4685-bbe6-e577adab14bb (carried, not re-swept) | PASS | 444186 / 465166 / 492855 | 391784 / 429329 / 483540 | 0.766 | 9.84 |  |
| mg:d466a3cb-a87f-4bf1-9da2-a074d9c4ef6f (carried, not re-swept) | PASS | 17251 / 17283 / 14083 | 17247 / 17300 / 14143 | 1 | 5.03 |  |
| mg:d490ac7f-2e06-469d-ab59-0584094ac5da (carried, not re-swept) | PASS | 18285 / 40821 / 40794 | 18079 / 40390 / 40390 | 1 | 6.52 |  |
| mg:d82c1bd4-4654-4f92-809d-32eba00a88f0 (carried, not re-swept) | PASS | 518400 / 518292 / 518232 | 518400 / 518244 / 518183 | 1 | 0.22 |  |
| mg:d8ed2e4b-8b7e-4b4d-8942-7ac0c4b7800a | WEAK | 518400 / 518400 / 518227 | 518400 / 518400 / 518071 | 1 | 5.34 | part of it looks different in the downloaded video (up to about 5% of the animation area differs from the preview). |
| mg:d9970c80-3703-4aa6-a4b1-882d7ce0e906 (carried, not re-swept) | PASS | 518400 / 518248 / 518186 | 518400 / 518295 / 518247 | 1 | 0.19 |  |
| mg:dbbdb754-7b3f-49c9-afd6-c4fea2afeec3 (carried, not re-swept) | PASS | 18000 / 18000 / 18251 | 18000 / 18000 / 18268 | 1 | 6.31 |  |
| mg:dcdf9f3a-2878-4788-af40-69007b040f8c (carried, not re-swept) | PASS | 518400 / 518360 / 518138 | 518400 / 518327 / 518139 | 1 | 0.97 |  |
| mg:dd96bb2f-ec3c-466b-84b6-23c5735339b7 | PASS | 518204 / 517868 / 515988 | 518268 / 517378 / 516027 | 1 | 1.52 |  |
| mg:dde936b2-bdc0-411d-800e-9fbfc34e3827 (carried, not re-swept) | PASS | 13637 / 22732 / 32731 | 11967 / 20164 / 27719 | 1 | 7.09 |  |
| mg:dfda4ffe-ab11-4da3-94e7-963a41d79fb4 (carried, not re-swept) | PASS | 507929 / 518275 / 482834 | 507960 / 518250 / 482825 | 1 | 2.06 |  |
| mg:e0d468df-601e-4ac6-befe-9870696b4f2c (carried, not re-swept) | PASS | 233820 / 233030 / 232845 | 233820 / 233098 / 232874 | 1 | 1.61 |  |
| mg:e7d1fceb-4526-42bc-b8a7-fec4407e5a51 | PASS | 105518 / 191296 / 192375 | 105448 / 191072 / 192375 | 1 | 2.42 |  |
| mg:e816057d-bd49-4a82-880c-d4555a9c1dce (carried, not re-swept) | PASS | 331538 / 331532 / 319092 | 331534 / 331530 / 319102 | 1 | 0.72 |  |
| mg:ea1d0a33-02a9-4d9e-ae44-99a4e133561c (carried, not re-swept) | PASS | 487117 / 504049 / 516535 | 487125 / 501005 / 517178 | 0.995 | 3.56 |  |
| mg:ec40c650-4d7d-476f-a891-fe4d722fdcca (carried, not re-swept) | PASS | 157078 / 167047 / 131050 | 157101 / 167053 / 130547 | 1 | 1.08 |  |
| mg:ec5bfc1f-7826-40ad-9657-46b33ab730e6 (carried, not re-swept) | PASS | 162579 / 173797 / 182346 | 163589 / 175241 / 182672 | 1 | 2.21 |  |
| mg:ec6ac23d-85e8-4b16-9135-7665f5a03aa8 (carried, not re-swept) | PASS | 518400 / 518400 / 518314 | 518400 / 518400 / 518239 | 1 | 2.45 |  |
| mg:ef4231df-8e0a-43b8-9dfc-76bac9c1eeb9 (carried, not re-swept) | PASS | 236480 / 236127 / 235784 | 239580 / 239670 / 239457 | 1 | 5.16 |  |
| mg:f00fd95b-31ae-4fda-ae41-cb1bbcb4df02 (carried, not re-swept) | PASS | 518383 / 518370 / 518347 | 518400 / 518348 / 518318 | 1 | 7.78 |  |
| mg:f3fb5e13-4727-45d2-8c1d-fb963b354a1e (carried, not re-swept) | PASS | 518400 / 518245 / 514951 | 518400 / 518270 / 518106 | 1 | 3.57 |  |
| mg:f4ed16bb-209c-4f61-89ea-4eb6a6909163 (carried, not re-swept) | PASS | 183616 / 184008 / 184006 | 183542 / 183924 / 183922 | 1 | 1.48 |  |
| mg:f52a0891-8de8-4fdd-a383-3e62a8793a0f | PASS | 518400 / 518400 / 518400 | 518400 / 518400 / 518400 | 1 | 1.38 |  |
| mg:f59761bb-89af-47ae-a79a-bbe0bf1a365c (carried, not re-swept) | PASS | 232029 / 230938 / 230718 | 232858 / 231026 / 230910 | 1 | 2.24 |  |
| mg:f7361a72-e5c6-4ed7-aebf-95fd541676d5 (carried, not re-swept) | PASS | 518400 / 515905 / 515650 | 518400 / 515725 / 515677 | 1 | 0.76 |  |
| mg:f767f837-0255-49c4-8f17-01a168f1f7a3 (carried, not re-swept) | PASS | 518400 / 517803 / 512784 | 518400 / 517701 / 512761 | 1 | 1.4 |  |
| mg:f9b5adcd-fc88-4f3b-b4f2-c74befe1317e (carried, not re-swept) | PASS | 61024 / 516703 / 517492 | 59385 / 516129 / 517655 | 1 | 3.24 |  |
| mg:fb80f5e4-170e-4cd0-a9da-e59829d9e8d5 (carried, not re-swept) | PASS | 429553 / 429523 / 429422 | 433696 / 432809 / 433700 | 1 | 1.33 |  |
| mg:fc1c2614-8907-4dd4-b0ea-0ef7f272a3e0 (carried, not re-swept) | PASS | 506520 / 516917 / 516705 | 506520 / 516563 / 513673 | 1 | 1.38 |  |
| mg:kb-beige-grid | PASS | 499004 / 498961 / 495938 | 498676 / 498437 / 495135 | 1 | 4.41 |  |
| mg:kb-chalkboard (carried, not re-swept) | PASS | 475495 / 21637 / 21758 | 498527 / 20909 / 20539 | 0.972 | 15.78 |  |
| mg:kb-collage-split | PASS | 322230 / 322212 / 321712 | 322466 / 322402 / 321885 | 1 | 1.72 |  |
| mg:kb-cream-window | WEAK | 316118 / 315427 / 315181 | 116453 / 116406 / 116209 | 0.324 | 139.15 | the downloaded video shows a different amount of the animation than the preview. |
| mg:kb-kraft-corner (carried, not re-swept) | PASS | 518400 / 518400 / 518388 | 518400 / 518400 / 518400 | 1 | 4.19 |  |
| mg:kb-latte-lines (carried, not re-swept) | PASS | 500259 / 500247 / 499910 | 499908 / 499787 / 499375 | 1 | 1.53 |  |
| mg:kb-parchment (carried, not re-swept) | PASS | 497704 / 497690 / 497680 | 497236 / 497235 / 497228 | 1 | 4.16 |  |
| mg:kb-split-dots | PASS | 464463 / 464408 / 463891 | 464438 / 464385 / 463860 | 1 | 1.55 |  |
| mg:kb-split-note (carried, not re-swept) | PASS | 464933 / 464865 / 464586 | 464868 / 464824 / 464555 | 1 | 1.24 |  |
| mg:ss-before-after (carried, not re-swept) | PASS | 61081 / 60955 / 60924 | 61072 / 61012 / 61053 | 1 | 2.25 |  |
| mg:ss-big-caption (carried, not re-swept) | PASS | 55410 / 58020 / 59857 | 56246 / 57964 / 58945 | 1 | 3.23 |  |
| mg:ss-big-number (carried, not re-swept) | PASS | 8008 / 7800 / 7078 | 7448 / 7558 / 6994 | 1 | 14.72 |  |
| mg:ss-chapter (carried, not re-swept) | PASS | 79699 / 81769 / 84773 | 81954 / 82639 / 85314 | 1 | 1.62 |  |
| mg:ss-checklist (carried, not re-swept) | PASS | 5886 / 7037 / 7029 | 5700 / 6675 / 6675 | 1 | 21.16 |  |
| mg:ss-cover-title (carried, not re-swept) | PASS | 5753 / 6253 / 6709 | 5657 / 5684 / 6103 | 1 | 9.06 |  |
| mg:ss-cta-follow (carried, not re-swept) | PASS | 9771 / 10807 / 9993 | 9780 / 10788 / 9973 | 1 | 7.6 |  |
| mg:ss-episode-badge (carried, not re-swept) | PASS | 5578 / 5712 / 5913 | 5584 / 5719 / 5917 | 1 | 2.75 |  |
| mg:ss-keyword-pop (carried, not re-swept) | PASS | 13948 / 13200 / 11735 | 13855 / 12910 / 11503 | 1 | 11.08 |  |
| mg:ss-name-bar (carried, not re-swept) | PASS | 16468 / 17378 / 17854 | 16540 / 17191 / 17671 | 1 | 4 |  |
| mg:ss-note-sticker (carried, not re-swept) | PASS | 21438 / 21956 / 22229 | 21457 / 22031 / 22233 | 1 | 3.77 |  |
| mg:ss-price-tag (carried, not re-swept) | PASS | 12890 / 13270 / 13674 | 12946 / 13295 / 13589 | 1 | 3.83 |  |
| mg:ss-quote-card (carried, not re-swept) | PASS | 102605 / 104206 / 107675 | 104156 / 106236 / 108338 | 1 | 2.81 |  |
| mg:ss-social-actions | PASS | 1872 / 3762 / 3724 | 1591 / 3625 / 3685 | 1 | 17.2 |  |
| mg:ss-step-list | PASS (measured WEAK) | 7787 / 73656 / 75053 | 50873 / 73569 / 73639 | 0.282 | 3.79 |  |
| micro-transitions | PASS | 518400 / 518357 / 518334 | 518400 / 518307 / 518272 | 1 | 1.2 |  |
| mk-background | PASS | 518400 / 518400 / 518400 | 518400 / 518400 / 518400 | 1 | 0.94 |  |
| mk-callout-highlight | PASS | 6581 / 6268 / 5668 | 6435 / 6178 / 5486 | 0.995 | 7.1 |  |
| mk-placeholder-grid | WEAK | 334627 / 336999 / 336944 | 335938 / 337353 / 337349 | 1 | 10.11 | part of it looks different in the downloaded video (up to about 19% of the animation area differs from the preview). |
| mk-progress-stat | PASS | 4843 / 4957 / 5598 | 5141 / 5158 / 5530 | 0.699 | 15.15 |  |
| multiplayer-cursors | PASS | 518295 / 518096 / 518160 | 501953 / 516511 / 510420 | 0.973 | 4.09 |  |
| news-ticker | PASS | 83736 / 76282 / 80950 | 83886 / 76609 / 79644 | 0.997 | 4.18 |  |
| notes-typing | PASS | 518400 / 517996 / 517752 | 518400 / 518130 / 517840 | 1 | 0.7 |  |
| notification-cascade | PASS | 163727 / 161917 / 162058 | 163653 / 161792 / 161883 | 1 | 1.76 |  |
| number-pop-in | PASS | 518400 / 518335 / 518327 | 518400 / 518361 / 518319 | 1 | 1.19 |  |
| nyt-graph | PASS | 518400 / 516521 / 516396 | 518400 / 518400 / 516473 | 1 | 2.25 |  |
| oscilloscope-trace | PASS | 516633 / 514545 / 515429 | 515366 / 514188 / 515973 | 1 | 1.15 |  |
| oversized-cursor | WEAK | 4172 / 5052 / 5164 | 1662 / 1638 / 5030 | 0.335 | 105.31 | the downloaded video shows a different amount of the animation than the preview. |
| page-slide | PASS | 44627 / 44645 / 44639 | 44619 / 44619 / 44623 | 1 | 2.8 |  |
| panel-reveal | PASS | 518400 / 518323 / 518301 | 518400 / 518329 / 518313 | 1 | 1.13 |  |
| per-word-crossfade | PASS | 518400 / 518199 / 518128 | 518400 / 518213 / 518136 | 1 | 0.97 |  |
| perspective-marquee | WEAK | 518400 / 517096 / 516773 | 518400 / 517411 / 517224 | 1 | 9.03 | part of it looks different in the downloaded video (up to about 5% of the animation area differs from the preview). |
| product-promo | PASS | 518390 / 518400 / 518400 | 518378 / 518218 / 518400 | 1 | 1.35 |  |
| push-in | PASS | 481459 / 216846 / 285146 | 480107 / 289833 / 321503 | 0.752 | 7.93 |  |
| rack-focus | PASS | 514357 / 507198 / 508532 | 513372 / 507207 / 510973 | 1 | 2.33 |  |
| reddit-post | PASS | 99693 / 99389 / 102333 | 100331 / 100393 / 102680 | 1 | 2.22 |  |
| rgb-glitch-text | WEAK | 2372 / 2367 / 2363 | 2152 / 2106 / 2108 | 1 | 71.2 | part of it looks different in the downloaded video (up to about 86% of the animation area differs from the preview). |
| ridged-burn | PASS | 518400 / 517964 / 517789 | 518400 / 517992 / 517838 | 1 | 2.97 |  |
| ripple-waves | PASS | 518400 / 517973 / 517664 | 518400 / 518400 / 516960 | 1 | 1.75 |  |
| rui:ai-generation-canvas (carried, not re-swept) | PASS | 445773 / 517866 / 516056 | 452828 / 518111 / 516540 | 0.989 | 3.01 |  |
| rui:animated-bar-chart (carried, not re-swept) | PASS | 518330 / 517929 / 517782 | 518310 / 518005 / 517928 | 1 | 1.21 |  |
| rui:animated-noise-grain | WEAK | 2451 / 2450 / 2461 | 333181 / 300468 / 219072 | 0.008 | 16.97 | the downloaded video shows a different amount of the animation than the preview. |
| rui:arrow-annotate (carried, not re-swept) | PASS | 186 / 434 / 505 | 179 / 387 / 465 | 1 | 14.9 |  |
| rui:audio-scrubber (carried, not re-swept) | PASS | 6968 / 7084 / 7201 | 6380 / 6410 / 6382 | 1 | 11.04 |  |
| rui:aurora-bg (carried, not re-swept) | PASS | 518400 / 518400 / 518400 | 518400 / 518400 / 518400 | 1 | 4.34 |  |
| rui:auto-fit-title (carried, not re-swept) | PASS | 518378 / 517757 / 517580 | 518394 / 518050 / 517724 | 1 | 3.78 |  |
| rui:badge-stamp (carried, not re-swept) | PASS | 2735 / 2686 / 2602 | 2974 / 2476 / 2468 | 0.837 | 12.34 |  |
| rui:bar-chart-race (carried, not re-swept) | PASS | 20303 / 13752 / 22196 | 20255 / 14060 / 22110 | 1 | 2.36 |  |
| rui:bento-pan (carried, not re-swept) | PASS | 517339 / 515770 / 513811 | 515793 / 516437 / 515902 | 1 | 2.88 |  |
| rui:blob-morph (carried, not re-swept) | PASS | 11895 / 11872 / 11868 | 11807 / 11791 / 11817 | 1 | 0.91 |  |
| rui:blur-focus-in (carried, not re-swept) | PASS | 9759 / 9733 / 9734 | 9664 / 9673 / 9655 | 1 | 12.43 |  |
| rui:blur-in (carried, not re-swept) | PASS | 17507 / 17477 / 17473 | 17526 / 17526 / 17497 | 1 | 3.17 |  |
| rui:blur-reveal | PASS | 518400 / 518400 / 518400 | 518400 / 518400 / 518400 | 1 | 1.39 |  |
| rui:browser-flow (carried, not re-swept) | PASS | 518380 / 517928 / 516078 | 518400 / 517981 / 516213 | 1 | 4.26 |  |
| rui:bubble-chart-pack (carried, not re-swept) | PASS | 22255 / 30261 / 30207 | 22135 / 30062 / 30111 | 1 | 6 |  |
| rui:calendar-month-fill (carried, not re-swept) | PASS | 518315 / 516090 / 517244 | 518276 / 516194 / 517249 | 1 | 1.41 |  |
| rui:callout-spotlight (carried, not re-swept) | PASS | 518400 / 518306 / 518274 | 518400 / 518314 / 518298 | 1 | 1.42 |  |
| rui:candlestick-chart (carried, not re-swept) | PASS | 22154 / 22162 / 22351 | 22249 / 22248 / 22239 | 0.999 | 2.96 |  |
| rui:caption-bumper (carried, not re-swept) | PASS | 518398 / 518121 / 518132 | 518400 / 518286 / 518058 | 1 | 5.71 |  |
| rui:caption-emoji-beat (carried, not re-swept) | PASS | 8279 / 8162 / 7095 | 8260 / 8145 / 7099 | 1 | 19 |  |
| rui:caption-highlight (carried, not re-swept) | PASS | 9588 / 9742 / 9774 | 8817 / 9307 / 9115 | 1 | 8.38 |  |
| rui:caption-scene (carried, not re-swept) | PASS | 86836 / 105034 / 116084 | 88608 / 105464 / 117957 | 1 | 3.4 |  |
| rui:changelog-entry | PASS | 518289 / 516991 / 516661 | 518372 / 517106 / 516838 | 1 | 1.72 |  |
| rui:chat-gpt (carried, not re-swept) | PASS | 518400 / 518141 / 517952 | 518400 / 518169 / 518052 | 1 | 1.09 |  |
| rui:chat-to-preview (carried, not re-swept) | PASS | 518384 / 518103 / 516618 | 518397 / 518187 / 516662 | 1 | 1.33 |  |
| rui:chromatic-aberration-wipe | WEAK | 518400 / 518400 / 518400 | 518400 / 518400 / 518400 | 1 | 57.49 | part of it looks different in the downloaded video (up to about 99% of the animation area differs from the preview). |
| rui:claude-chat (carried, not re-swept) | PASS | 518400 / 518336 / 518213 | 518400 / 518325 / 518232 | 1 | 1.13 |  |
| rui:claude-code (carried, not re-swept) | PASS | 518400 / 493677 / 491684 | 518400 / 493560 / 488730 | 1 | 1.92 |  |
| rui:code-accordion (carried, not re-swept) | PASS | 518346 / 517431 / 517439 | 518326 / 517514 / 517664 | 1 | 3.03 |  |
| rui:code-diff-wipe (carried, not re-swept) | PASS | 518376 / 517967 / 517532 | 518384 / 517977 / 516222 | 1 | 3.57 |  |
| rui:code-reveal (carried, not re-swept) | PASS | 518376 / 517931 / 517722 | 518350 / 517260 / 516956 | 1 | 1.97 |  |
| rui:comment-callout | PASS | 518400 / 518077 / 517469 | 518359 / 517977 / 517679 | 1 | 3.95 |  |
| rui:commit-graph (carried, not re-swept) | PASS | 518381 / 517870 / 517621 | 518359 / 517887 / 517568 | 1 | 1.38 |  |
| rui:comparison-bars (carried, not re-swept) | PASS | 7963 / 13848 / 13846 | 8243 / 14126 / 14115 | 1 | 4.55 |  |
| rui:comparison-table (carried, not re-swept) | PASS | 518387 / 517948 / 517752 | 518400 / 517923 / 517860 | 1 | 1.35 |  |
| rui:confetti-burst | WEAK | 1131 / 0 / 0 | 1222 / 0 / 0 | 0.941 | 52.9 | part of it looks different in the downloaded video (up to about 42% of the animation area differs from the preview). |
| rui:connector-lines (carried, not re-swept) | PASS | 259 / 342 / 333 | 209 / 291 / 287 | 1 | 24.05 |  |
| rui:countdown-timer (carried, not re-swept) | PASS | 518392 / 518281 / 518234 | 518398 / 518277 / 518267 | 1 | 1.24 |  |
| rui:counter | WEAK | 9757 / 8441 / 10294 | 10347 / 9115 / 10435 | 0.93 | 54.85 | part of it looks different in the downloaded video (up to about 47% of the animation area differs from the preview). |
| rui:cursor-path | WEAK | 313 / 382 / 477 | 339 / 416 / 542 | 0 | 83.62 | the downloaded video shows a different amount of the animation than the preview. |
| rui:dashboard-populate (carried, not re-swept) | PASS | 518400 / 517758 / 517598 | 518400 / 518017 / 517747 | 1 | 3.07 |  |
| rui:dashed-path-travel (carried, not re-swept) | PASS | 282 / 324 / 350 | 284 / 321 / 343 | 1 | 9.82 |  |
| rui:data-flow-pipes (carried, not re-swept) | PASS | 518165 / 517062 / 516504 | 518036 / 517375 / 518164 | 1 | 2.17 |  |
| rui:data-story (carried, not re-swept) | PASS | 518360 / 517421 / 518399 | 518400 / 517846 / 518400 | 1 | 3.3 |  |
| rui:depth-of-field-blur (carried, not re-swept) | PASS | 518399 / 517231 / 516288 | 518400 / 517076 / 515947 | 1 | 1.43 |  |
| rui:directional-wipe (carried, not re-swept) | PASS | 518400 / 518400 / 518400 | 518400 / 518400 / 518400 | 1 | 1.38 |  |
| rui:donut-chart | WEAK | 13565 / 14233 / 14226 | 13395 / 14043 / 14005 | 1 | 15.04 | part of it looks different in the downloaded video (up to about 7% of the animation area differs from the preview). |
| rui:drag-drop-flow (carried, not re-swept) | PASS | 518336 / 517271 / 516611 | 518380 / 517375 / 517207 | 1 | 3.7 |  |
| rui:dynamic-grid (carried, not re-swept) | PASS | 518400 / 518400 / 517411 | 518400 / 518400 / 518400 | 0.999 | 1.56 |  |
| rui:ecosystem-orbit (carried, not re-swept) | PASS | 512923 / 512737 / 517310 | 512600 / 512616 / 516990 | 1 | 3.26 |  |
| rui:end-card (carried, not re-swept) | PASS | 518396 / 518136 / 517965 | 518400 / 518249 / 518070 | 1 | 3.9 |  |
| rui:fade-in | PASS | 4520 / 4504 / 4502 | 4451 / 4454 / 4447 | 1 | 13.84 |  |
| rui:fade-out (carried, not re-swept) | PASS | 3815 / 3806 / 3805 | 3802 / 3802 / 3780 | 1 | 17.39 |  |
| rui:faq-accordion (carried, not re-swept) | PASS | 518370 / 517638 / 517660 | 518394 / 517746 / 517603 | 1 | 1.27 |  |
| rui:feature-list (carried, not re-swept) | PASS | 518394 / 517966 / 517719 | 518400 / 518136 / 517883 | 1 | 3.73 |  |
| rui:file-tree-reveal (carried, not re-swept) | PASS | 518340 / 518106 / 517923 | 518361 / 518161 / 518023 | 1 | 1.17 |  |
| rui:follow-through (carried, not re-swept) | PASS | 1334 / 391 / 211 | 1378 / 407 / 217 | 1 | 9.4 |  |
| rui:form-fill-sequence (carried, not re-swept) | PASS | 518365 / 516197 / 515153 | 518387 / 516294 / 515207 | 1 | 1.46 |  |
| rui:frosted-glass-wipe | WEAK | 518400 / 518400 / 518400 | 518400 / 518400 / 518400 | 1 | 10.74 | part of it looks different in the downloaded video (up to about 8% of the animation area differs from the preview). |
| rui:funnel-chart | PASS | 16307 / 17714 / 17697 | 16216 / 17602 / 17587 | 1 | 3.79 |  |
| rui:gantt-timeline (carried, not re-swept) | PASS | 2975 / 2983 / 2989 | 3032 / 3051 / 3045 | 1 | 14.21 |  |
| rui:gauge-dial | WEAK | 6561 / 6703 / 6675 | 6460 / 6583 / 6572 | 0.999 | 10.24 | part of it looks different in the downloaded video (up to about 4% of the animation area differs from the preview). |
| rui:globe-arc (carried, not re-swept) | PASS | 19827 / 17268 / 19104 | 19348 / 16987 / 19143 | 1 | 1.41 |  |
| rui:glow-pulse (carried, not re-swept) | PASS | 6313 / 9294 / 6102 | 6318 / 9479 / 6092 | 1 | 4.55 |  |
| rui:handwriting-text (carried, not re-swept) | PASS | 2685 / 5448 / 7217 | 2625 / 5365 / 7055 | 1 | 9.85 |  |
| rui:heatmap-grid (carried, not re-swept) | PASS | 13005 / 27628 / 39229 | 13137 / 28168 / 39243 | 0.989 | 3.74 |  |
| rui:hero-device-assemble (carried, not re-swept) | PASS | 518382 / 517804 / 503796 | 518400 / 518087 / 514419 | 0.997 | 4.94 |  |
| rui:hook-card (carried, not re-swept) | PASS | 518396 / 517578 / 517155 | 518400 / 517828 / 517673 | 1 | 5.8 |  |
| rui:ik-rig (carried, not re-swept) | PASS | 6615 / 6376 / 6452 | 6562 / 6377 / 6428 | 1 | 2.53 |  |
| rui:image-expand (carried, not re-swept) | PASS | 387013 / 116828 / 88083 | 391227 / 108565 / 50597 | 0.62 | 1.06 |  |
| rui:infinite-marquee (carried, not re-swept) | PASS | 14830 / 14819 / 14923 | 14914 / 14898 / 14988 | 1 | 5.51 |  |
| rui:intro (carried, not re-swept) | PASS | 518393 / 518027 / 517746 | 518400 / 518247 / 517466 | 1 | 8.28 |  |
| rui:kanban-move (carried, not re-swept) | PASS | 518333 / 517675 / 517589 | 518389 / 517781 / 517627 | 1 | 1.31 |  |
| rui:karaoke-captions (carried, not re-swept) | PASS | 10998 / 12236 / 12555 | 11066 / 11688 / 12174 | 1 | 5.32 |  |
| rui:light-rays (carried, not re-swept) | PASS | 518400 / 518355 / 504716 | 518400 / 518400 / 502934 | 0.999 | 1.65 |  |
| rui:light-sweep-text (carried, not re-swept) | PASS | 9454 / 9276 / 9241 | 9336 / 9211 / 9178 | 1 | 5.53 |  |
| rui:light-tunnel-bg (carried, not re-swept) | PASS | 518400 / 518400 / 518400 | 518400 / 518400 / 518400 | 1 | 0.96 |  |
| rui:line-chart-draw (carried, not re-swept) | PASS | 46376 / 48553 / 45978 | 45443 / 50093 / 48289 | 1 | 4.1 |  |
| rui:liquid-text-morph | WEAK | 8369 / 8717 / 8998 | 5008 / 8109 / 8179 | 0.746 | 46.16 | part of it looks different in the downloaded video (up to about 59% of the animation area differs from the preview). |
| rui:live-code-split (carried, not re-swept) | PASS | 518382 / 517782 / 517186 | 518386 / 517891 / 517524 | 1 | 2.49 |  |
| rui:logo-reveal (carried, not re-swept) | PASS | 518400 / 518277 / 517663 | 518400 / 518219 / 518042 | 1 | 2.35 |  |
| rui:logo-wall | PASS | 518390 / 517458 / 517832 | 518400 / 517520 / 517344 | 1 | 1.39 |  |
| rui:lower-third (carried, not re-swept) | PASS | 21048 / 20849 / 21060 | 21015 / 20785 / 20819 | 1 | 3.9 |  |
| rui:marker-highlight (carried, not re-swept) | PASS | 76592 / 88485 / 87516 | 76392 / 87384 / 87339 | 1 | 3.85 |  |
| rui:masked-slide-reveal (carried, not re-swept) | PASS | 33621 / 33550 / 33544 | 33459 / 33459 / 33384 | 1 | 8.34 |  |
| rui:matrix-decode (carried, not re-swept) | PASS | 6144 / 7170 / 7251 | 6020 / 6836 / 6836 | 1 | 5.23 |  |
| rui:mesh-gradient-bg (carried, not re-swept) | PASS | 518400 / 518400 / 518400 | 518400 / 518400 / 518400 | 1 | 0.77 |  |
| rui:metric-ticker (carried, not re-swept) | PASS | 517421 / 515380 / 517064 | 517423 / 515449 / 516977 | 1 | 3.14 |  |
| rui:motion-trail (carried, not re-swept) | PASS | 6564 / 6566 / 6580 | 6520 / 6511 / 6623 | 1 | 15.47 |  |
| rui:multi-device-lineup | WEAK | 32550 / 35339 / 36223 | 32194 / 35308 / 36091 | 1 | 6.82 | part of it looks different in the downloaded video (up to about 3% of the animation area differs from the preview). |
| rui:neon-flicker-text (carried, not re-swept) | PASS | 33239 / 32163 / 32538 | 32979 / 31947 / 32250 | 1 | 2.82 |  |
| rui:news-ticker-bar (carried, not re-swept) | PASS | 76468 / 78839 / 81539 | 76428 / 78888 / 80731 | 1 | 3.42 |  |
| rui:notification-stack (carried, not re-swept) | PASS | 29812 / 54089 / 55156 | 29572 / 53344 / 54850 | 1 | 2.34 |  |
| rui:opencode (carried, not re-swept) | PASS | 518384 / 518072 / 517711 | 518381 / 517829 / 517337 | 1 | 0.49 |  |
| rui:orbit-motion | WEAK | 3659 / 3634 / 3644 | 3473 / 3494 / 3419 | 1 | 25.89 | part of it looks different in the downloaded video (up to about 13% of the animation area differs from the preview). |
| rui:org-chart-build (carried, not re-swept) | PASS | 518236 / 516726 / 516642 | 518399 / 516970 / 517247 | 1 | 1.36 |  |
| rui:parallax-layers (carried, not re-swept) | PASS | 518400 / 517832 / 517686 | 518400 / 517617 / 517356 | 1 | 1.22 |  |
| rui:path-draw (carried, not re-swept) | PASS | 1046 / 1128 / 1087 | 1185 / 1275 / 1252 | 1 | 10.67 |  |
| rui:perspective-marquee | WEAK | 518400 / 517479 / 517459 | 518400 / 517576 / 517392 | 1 | 4.84 | part of it looks different in the downloaded video (up to about 4% of the animation area differs from the preview). |
| rui:pie-slice-reveal (carried, not re-swept) | PASS | 18650 / 24988 / 25108 | 18523 / 24798 / 24960 | 1 | 2.7 |  |
| rui:poll-overlay (carried, not re-swept) | PASS | 198389 / 197958 / 197218 | 198389 / 198570 / 196648 | 1 | 2.19 |  |
| rui:pricing-card (carried, not re-swept) | PASS | 518390 / 517793 / 517534 | 518400 / 517935 / 517617 | 1 | 2.28 |  |
| rui:progress-bar (carried, not re-swept) | PASS | 11488 / 11444 / 11438 | 11174 / 10979 / 10960 | 1 | 3.86 |  |
| rui:quiz-question | PASS | 518334 / 517383 / 516593 | 518365 / 517513 / 516207 | 1 | 1.2 |  |
| rui:quote-card (carried, not re-swept) | PASS | 518392 / 518083 / 517837 | 518400 / 518190 / 517999 | 1 | 4.08 |  |
| rui:radar-chart (carried, not re-swept) | PASS | 2635 / 21832 / 22827 | 2699 / 21852 / 22806 | 0.997 | 22.56 |  |
| rui:reaction-burst (carried, not re-swept) | PASS | 7168 / 13162 / 17765 | 7018 / 12859 / 16840 | 0.979 | 8.13 |  |
| rui:rgb-glitch-text | PASS | 39986 / 39108 / 38728 | 40206 / 39665 / 38551 | 1 | 4.61 |  |
| rui:roadmap-lanes (carried, not re-swept) | PASS | 518378 / 517768 / 508386 | 518399 / 517948 / 506961 | 0.999 | 1.37 |  |
| rui:rotate-in (carried, not re-swept) | PASS | 6377 / 6316 / 6316 | 6371 / 6309 / 6293 | 1 | 17.9 |  |
| rui:scanline-crt (carried, not re-swept) | PASS | 98659 / 88423 / 82345 | 145160 / 124019 / 84956 | 0.699 | 12.34 |  |
| rui:scatter-plot-pop (carried, not re-swept) | PASS | 3920 / 3895 / 3895 | 4074 / 4076 / 4034 | 0.993 | 13.99 |  |
| rui:scramble-text (carried, not re-swept) | PASS | 14790 / 17659 / 17647 | 14836 / 17722 / 17714 | 1 | 3.58 |  |
| rui:search-results-populate | PASS | 518395 / 517619 / 517193 | 518400 / 517508 / 517302 | 1 | 1.4 |  |
| rui:shape-layer (carried, not re-swept) | PASS | 2131 / 2549 / 2168 | 1919 / 2178 / 1925 | 1 | 13.64 |  |
| rui:shape-morph (carried, not re-swept) | PASS | 17011 / 12816 / 9657 | 16931 / 12733 / 9573 | 1 | 0.81 |  |
| rui:showcase (carried, not re-swept) | PASS | 518329 / 517562 / 517883 | 518400 / 517813 / 518033 | 1 | 3.9 |  |
| rui:simulated-cursor (carried, not re-swept) | PASS | 325 / 919 / 924 | 303 / 879 / 879 | 1 | 11.96 |  |
| rui:skew-in (carried, not re-swept) | PASS | 33258 / 33304 / 33277 | 33092 / 33320 / 33253 | 1 | 1.81 |  |
| rui:slide-left (carried, not re-swept) | PASS | 7690 / 7690 / 7684 | 7686 / 7689 / 7680 | 1 | 16.61 |  |
| rui:slide-up (carried, not re-swept) | PASS | 6684 / 6682 / 6678 | 6685 / 6685 / 6683 | 1 | 2.87 |  |
| rui:slit-scan | WEAK | 4329 / 4444 / 4492 | 4271 / 4277 / 4314 | 1 | 27.03 | part of it looks different in the downloaded video (up to about 3% of the animation area differs from the preview). |
| rui:slot-roll (carried, not re-swept) | PASS | 6315 / 6831 / 6827 | 6302 / 6822 / 6815 | 1 | 4.16 |  |
| rui:sparkline-row (carried, not re-swept) | PASS | 2769 / 2971 / 2997 | 2732 / 2946 / 2943 | 1 | 18.33 |  |
| rui:spatial-push (carried, not re-swept) | PASS | 518400 / 518400 / 518400 | 518400 / 518400 / 518400 | 1 | 1.38 |  |
| rui:speaker-label-captions (carried, not re-swept) | PASS | 8283 / 8229 / 21591 | 8221 / 8175 / 23962 | 0.997 | 7.54 |  |
| rui:split-screen (carried, not re-swept) | PASS | 516636 / 518318 / 518216 | 516181 / 518388 / 518400 | 1 | 1.37 |  |
| rui:split-text-chars (carried, not re-swept) | PASS | 12763 / 12762 / 12738 | 12619 / 12657 / 12596 | 1 | 4.74 |  |
| rui:sports-scorebug (carried, not re-swept) | PASS | 18503 / 18071 / 18279 | 18474 / 17992 / 18159 | 1 | 4.52 |  |
| rui:spring-in (carried, not re-swept) | PASS | 6889 / 6904 / 6898 | 6759 / 6887 / 6868 | 1 | 16.95 |  |
| rui:squash-stretch | PASS | 1082 / 1093 / 929 | 1057 / 1054 / 880 | 1 | 23.06 |  |
| rui:stacked-area-chart (carried, not re-swept) | PASS | 5996 / 30304 / 39799 | 6042 / 30375 / 39437 | 1 | 8.29 |  |
| rui:staggered-fade-up (carried, not re-swept) | PASS | 13720 / 13678 / 13660 | 13616 / 13624 / 13585 | 1 | 6.3 |  |
| rui:stat-card (carried, not re-swept) | PASS | 517310 / 517889 / 515466 | 501250 / 516848 / 516060 | 0.993 | 3.18 |  |
| rui:stroke-to-fill-text (carried, not re-swept) | PASS | 11734 / 13963 / 16069 | 10370 / 12984 / 15780 | 1 | 12.55 |  |
| rui:subtitle-translate (carried, not re-swept) | PASS | 26465 / 0 / 0 | 26460 / 0 / 0 | 1 | 4.1 |  |
| rui:tab-switch-panel (carried, not re-swept) | PASS | 518377 / 517971 / 506148 | 518366 / 518040 / 505738 | 1 | 1.2 |  |
| rui:team-grid (carried, not re-swept) | PASS | 518301 / 517677 / 517506 | 516670 / 515150 / 515490 | 0.999 | 1.85 |  |
| rui:terminal-simulator (carried, not re-swept) | PASS | 518358 / 517795 / 517498 | 518374 / 517859 / 517639 | 1 | 1.64 |  |
| rui:text-animator (carried, not re-swept) | PASS | 18306 / 26973 / 26976 | 20739 / 27034 / 26998 | 1 | 10.46 |  |
| rui:text-reveal-shader (carried, not re-swept) | PASS | 518400 / 518277 / 517910 | 518400 / 518283 / 517938 | 1 | 0.09 |  |
| rui:timeline-steps (carried, not re-swept) | PASS | 518399 / 518317 / 518210 | 518400 / 518310 / 518261 | 1 | 3.68 |  |
| rui:title-card (carried, not re-swept) | PASS | 518397 / 518168 / 518225 | 518400 / 518295 / 518053 | 1 | 4.5 |  |
| rui:topographic-lines-bg (carried, not re-swept) | PASS | 518400 / 515489 / 510557 | 518400 / 518400 / 518400 | 1 | 2.91 |  |
| rui:tracking-in | PASS | 11462 / 11611 / 11609 | 11366 / 11533 / 11512 | 1 | 12.46 |  |
| rui:transcript-scroll | WEAK | 2189 / 2165 / 1812 | 2491 / 2477 / 2590 | 0.799 | 60.67 | part of it looks different in the downloaded video (up to about 77% of the animation area differs from the preview). |
| rui:transition-blinds | WEAK | 518400 / 518400 / 518400 | 518400 / 518400 / 518400 | 1 | 65.69 | part of it looks different in the downloaded video (up to about 50% of the animation area differs from the preview). |
| rui:transition-card-flip (carried, not re-swept) | PASS | 518400 / 518400 / 518400 | 518400 / 518400 / 518400 | 1 | 1.38 |  |
| rui:transition-circle-reveal (carried, not re-swept) | PASS | 518400 / 518400 / 518400 | 518400 / 518400 / 518400 | 1 | 1.38 |  |
| rui:transition-clock-wipe | PASS | 518400 / 518400 / 518400 | 518400 / 518400 / 518400 | 1 | 1.38 |  |
| rui:transition-fade (carried, not re-swept) | PASS | 518400 / 518400 / 518400 | 518400 / 518400 / 518400 | 1 | 1.38 |  |
| rui:transition-light-leak (carried, not re-swept) | PASS | 518400 / 518400 / 518400 | 518400 / 518400 / 518400 | 1 | 1.38 |  |
| rui:transition-liquid-warp (carried, not re-swept) | PASS | 518400 / 518400 / 518400 | 518400 / 518400 / 518400 | 1 | 3.24 |  |
| rui:transition-morph-shape | WEAK | 518400 / 518400 / 518400 | 518400 / 518400 / 518400 | 1 | 52.16 | part of it looks different in the downloaded video (up to about 35% of the animation area differs from the preview). |
| rui:transition-slide | PASS | 518400 / 518400 / 518400 | 518400 / 518400 / 518400 | 1 | 1.38 |  |
| rui:transition-whip-pan (carried, not re-swept) | PASS | 518400 / 518400 / 518400 | 518400 / 518400 / 518400 | 1 | 1.38 |  |
| rui:transition-wipe (carried, not re-swept) | PASS | 518400 / 518400 / 518400 | 518400 / 518400 / 518400 | 1 | 1.38 |  |
| rui:treemap-blocks (carried, not re-swept) | PASS | 67280 / 90286 / 90500 | 67022 / 89780 / 89743 | 1 | 3.31 |  |
| rui:typewriter (carried, not re-swept) | PASS | 13713 / 22556 / 23919 | 13709 / 22550 / 23911 | 1 | 3.06 |  |
| rui:v0 (carried, not re-swept) | PASS | 518400 / 518119 / 517735 | 518400 / 518158 / 517896 | 1 | 0.8 |  |
| rui:variable-font-morph (carried, not re-swept) | PASS | 10783 / 11641 / 14005 | 10759 / 11581 / 14011 | 1 | 4.3 |  |
| rui:voice-note-bubble (carried, not re-swept) | PASS | 13395 / 12749 / 13300 | 13361 / 12519 / 13106 | 1 | 2.79 |  |
| rui:waterfall-chart (carried, not re-swept) | PASS | 9670 / 17093 / 20210 | 9781 / 17133 / 20197 | 1 | 6.35 |  |
| rui:wave-text (carried, not re-swept) | PASS | 10524 / 10559 / 10530 | 10244 / 10219 / 10266 | 1 | 7.17 |  |
| rui:weather-card (carried, not re-swept) | PASS | 518396 / 517907 / 517599 | 518399 / 517999 / 517727 | 1 | 1.48 |  |
| rui:word-pop-captions (carried, not re-swept) | PASS | 10709 / 8891 / 15058 | 10724 / 8863 / 15176 | 1 | 3.08 |  |
| rui:zoom-through (carried, not re-swept) | PASS | 518400 / 518400 / 518400 | 518400 / 518400 / 518400 | 1 | 1.76 |  |
| share-sheet-carousel | PASS | 164160 / 163578 / 161250 | 164160 / 163346 / 160145 | 0.998 | 8.78 |  |
| skeleton-reveal | PASS | 518400 / 518400 / 518400 | 518400 / 518372 / 518355 | 1 | 1.11 |  |
| slack-notification-ad | PASS | 160916 / 119878 / 99855 | 158790 / 120378 / 97508 | 0.993 | 3.78 |  |
| slot-machine-roll | PASS | 518400 / 518366 / 518354 | 518400 / 518364 / 518343 | 1 | 1.07 |  |
| snow | PASS | 2298 / 2220 / 2209 | 2399 / 2347 / 2241 | 0.993 | 5.32 |  |
| social-proof-card | PASS | 518043 / 509975 / 509258 | 517926 / 510373 / 509737 | 1 | 1.2 |  |
| spain-map | PASS | 276410 / 278854 / 512190 | 237355 / 265747 / 508550 | 0.954 | 0.8 |  |
| spiral-galaxy | PASS | 518400 / 515118 / 511028 | 518400 / 518012 / 511929 | 1 | 1.92 |  |
| spring-pop | PASS | 478752 / 507624 / 518400 | 477217 / 505137 / 518400 | 0.998 | 0.75 |  |
| stagger-lattice | PASS | 518400 / 518400 / 518400 | 518400 / 518400 / 518400 | 1 | 2.24 |  |
| staggered-fade-up | PASS | 2760 / 2789 / 2879 | 2706 / 2736 / 2838 | 1 | 2.21 |  |
| starfield | PASS | 277 / 256 / 229 | 337 / 290 / 266 | 0.974 | 10.94 |  |
| sticky-mock-swap | PASS | 453827 / 444110 / 451841 | 450942 / 445710 / 451727 | 1 | 2.33 |  |
| stop-motion-cadence | PASS | 518400 / 518385 / 514603 | 518400 / 518400 / 514743 | 1 | 4.55 |  |
| svg-line-draw-loader | PASS | 518400 / 518298 / 518245 | 518400 / 518308 / 518259 | 1 | 0.65 |  |
| swirl-vortex | PASS | 12883 / 502707 / 518400 | 17422 / 518400 / 518400 | 0.748 | 6.46 |  |
| tabs-slide-indicator | PASS | 518400 / 518246 / 518182 | 518400 / 518367 / 518343 | 1 | 1.27 |  |
| text-shimmer | PASS | 13793 / 13781 / 13769 | 13807 / 13807 / 13795 | 1 | 3.29 |  |
| text-state-swap | PASS | 518400 / 518330 / 518316 | 518400 / 518288 / 518242 | 1 | 0.49 |  |
| thermal-distortion | PASS | 518400 / 518400 / 518399 | 518400 / 518400 / 518400 | 1 | 1.82 |  |
| thread-message-stack | WEAK | 518400 / 518233 / 518035 | 496994 / 495163 / 486161 | 0.958 | 18.81 | part of it looks different in the downloaded video (up to about 19% of the animation area differs from the preview). |
| tiktok-follow | PASS | 9457 / 8508 / 8139 | 9446 / 8131 / 8207 | 1 | 5.21 |  |
| tilt-card | WEAK | 26680 / 17246 / 23251 | 27121 / 25389 / 24814 | 0.777 | 16.28 | part of it looks different in the downloaded video (up to about 8% of the animation area differs from the preview). |
| top-down-letters | PASS | 518400 / 518111 / 518056 | 518400 / 518174 / 518088 | 1 | 3.04 |  |
| tpl:free:bar-chart-anim (carried, not re-swept) | PASS | 518227 / 518134 / 518183 | 518271 / 518127 / 518275 | 1 | 0.3 |  |
| tpl:free:bounce-in-headline (carried, not re-swept) | PASS | 518400 / 518247 / 518229 | 518400 / 518400 / 518280 | 1 | 0.5 |  |
| tpl:free:brush-stroke-reveal (carried, not re-swept) | PASS | 518400 / 518283 / 518151 | 518400 / 518289 / 518163 | 1 | 0.53 |  |
| tpl:free:camera-shake (carried, not re-swept) | PASS | 518397 / 517773 / 518180 | 518400 / 518354 / 518315 | 1 | 1.58 |  |
| tpl:free:card-flip-transition | WEAK | 518399 / 288136 / 215439 | 518400 / 252749 / 518240 | 0.461 | 103.18 | the downloaded video shows a different amount of the animation than the preview. |
| tpl:free:chapter-title (carried, not re-swept) | PASS | 518400 / 517735 / 517890 | 518400 / 517801 / 518092 | 1 | 0.77 |  |
| tpl:free:character-jumping (carried, not re-swept) | PASS | 518400 / 518400 / 518400 | 518400 / 518400 / 518400 | 1 | 0.77 |  |
| tpl:free:community-chat | WEAK | 505789 / 155661 / 501611 | 504017 / 152203 / 500660 | 0.951 | 9.39 | part of it looks different in the downloaded video (up to about 7% of the animation area differs from the preview). |
| tpl:free:end-card (carried, not re-swept) | PASS | 9181 / 513033 / 515929 | 8098 / 513961 / 515809 | 0.916 | 4.25 |  |
| tpl:free:eye-reveal (carried, not re-swept) | PASS | 512966 / 513309 / 505292 | 513081 / 513421 / 505337 | 1 | 0.19 |  |
| tpl:free:fireworks-burst (carried, not re-swept) | PASS | 518328 / 517915 / 517624 | 518318 / 517996 / 517922 | 1 | 0.24 |  |
| tpl:free:flip-page-transition | WEAK | 518400 / 518400 / 512535 | 518400 / 518400 / 476479 | 0.935 | 49.82 | part of it looks different in the downloaded video (up to about 30% of the animation area differs from the preview). |
| tpl:free:four-tone-mono-titler (carried, not re-swept) | PASS | 518396 / 518400 / 518400 | 518400 / 518400 / 518400 | 1 | 1.04 |  |
| tpl:free:glitch-text (carried, not re-swept) | PASS | 518174 / 518344 / 518176 | 518192 / 518348 / 518397 | 1 | 3.55 |  |
| tpl:free:gradient-text-sweep (carried, not re-swept) | PASS | 515350 / 512034 / 514348 | 506558 / 512204 / 518396 | 0.999 | 3.42 |  |
| tpl:free:ink-spread-transition (carried, not re-swept) | PASS | 518400 / 518351 / 518263 | 518400 / 518201 / 518215 | 1 | 1.1 |  |
| tpl:free:kinetic-word-stack (carried, not re-swept) | PASS | 517091 / 514368 / 518142 | 516871 / 514439 / 518265 | 1 | 0.97 |  |
| tpl:free:kpi-counter (carried, not re-swept) | PASS | 500017 / 443471 / 444655 | 427554 / 426743 / 444131 | 0.894 | 2.91 |  |
| tpl:free:line-chart-anim (carried, not re-swept) | PASS | 518097 / 518055 / 518107 | 518164 / 518091 / 518205 | 1 | 0.83 |  |
| tpl:free:logo-blur-reveal (carried, not re-swept) | PASS | 518400 / 518216 / 518220 | 518400 / 518196 / 518245 | 1 | 0.61 |  |
| tpl:free:logo-bounce-drop (carried, not re-swept) | PASS | 518333 / 517809 / 517917 | 518282 / 517835 / 517945 | 1 | 0.9 |  |
| tpl:free:logo-mask-wipe (carried, not re-swept) | PASS | 518400 / 518398 / 518326 | 518400 / 518400 / 518368 | 1 | 2.52 |  |
| tpl:free:logo-split-reveal (carried, not re-swept) | PASS | 518340 / 517930 / 517962 | 518288 / 517970 / 518038 | 1 | 0.49 |  |
| tpl:free:logo-stroke-draw (carried, not re-swept) | PASS | 518400 / 518400 / 518303 | 518400 / 518400 / 518304 | 1 | 2.08 |  |
| tpl:free:loop-grid-wave (carried, not re-swept) | PASS | 511247 / 508044 / 510830 | 510520 / 507983 / 510520 | 1 | 1.05 |  |
| tpl:free:lower-third-glass-card | WEAK | 348238 / 494144 / 508421 | 39820 / 476029 / 509983 | 0.118 | 1.15 | the downloaded video shows a different amount of the animation than the preview. |
| tpl:free:neon-sign (carried, not re-swept) | PASS | 518400 / 518025 / 513111 | 518400 / 518109 / 512694 | 1 | 0.22 |  |
| tpl:free:parallax-pan (carried, not re-swept) | PASS | 413046 / 410250 / 326119 | 412257 / 410294 / 328270 | 0.999 | 1.42 |  |
| tpl:free:particle-snow (carried, not re-swept) | PASS | 148298 / 293387 / 517837 | 131506 / 261618 / 517947 | 0.953 | 1.81 |  |
| tpl:free:pencil-draw (carried, not re-swept) | PASS | 518023 / 516595 / 516015 | 517982 / 516578 / 515810 | 1 | 0.7 |  |
| tpl:free:pixel-candlestick-ohlc | PASS | 517281 / 517163 / 518400 | 516479 / 516820 / 518400 | 1 | 1.51 |  |
| tpl:free:pixel-mosaic-transition (carried, not re-swept) | PASS | 518400 / 383375 / 516310 | 518400 / 357031 / 515718 | 0.983 | 5.56 |  |
| tpl:free:pixel-typewriter-quote (carried, not re-swept) | PASS | 517580 / 518400 / 517818 | 517542 / 518400 / 517913 | 1 | 3.02 |  |
| tpl:free:pixel-waterfall-cycle | PASS | 502942 / 509009 / 517966 | 443490 / 508834 / 517959 | 1 | 2.17 |  |
| tpl:free:pourover-drip-fill-gauge (carried, not re-swept) | PASS | 518400 / 518400 / 518399 | 518400 / 518400 / 518400 | 1 | 3.72 |  |
| tpl:free:racing-chart (carried, not re-swept) | PASS | 79302 / 518109 / 517419 | 78986 / 518130 / 518243 | 0.991 | 2.27 |  |
| tpl:free:scramble-text (carried, not re-swept) | PASS | 517253 / 518046 / 518196 | 516829 / 518202 / 518273 | 1 | 0.87 |  |
| tpl:free:shatter-reveal (carried, not re-swept) | PASS | 518345 / 518292 / 518305 | 518335 / 518400 / 518304 | 1 | 3.82 |  |
| tpl:free:slide-wipe (carried, not re-swept) | PASS | 518395 / 518346 / 518400 | 518400 / 518400 / 518400 | 1 | 1.35 |  |
| tpl:free:social-reel | PASS | 490241 / 379618 / 510844 | 485165 / 370518 / 497544 | 0.992 | 1.24 |  |
| tpl:free:split-screen (carried, not re-swept) | PASS | 265465 / 264145 / 268497 | 265443 / 264108 / 267839 | 0.999 | 0.79 |  |
| tpl:free:starfield (carried, not re-swept) | PASS | 518400 / 516983 / 516954 | 518400 / 517114 / 517072 | 1 | 1.32 |  |
| tpl:free:text-mask-reveal (carried, not re-swept) | PASS | 518395 / 518264 / 518151 | 480310 / 518172 / 517973 | 0.941 | 5.17 |  |
| tpl:free:thinking-bubble (carried, not re-swept) | PASS | 518400 / 518397 / 518178 | 518400 / 518397 / 518175 | 1 | 0.31 |  |
| tpl:free:transition-circle-wipe (carried, not re-swept) | PASS | 518362 / 311312 / 518343 | 518396 / 286452 / 518373 | 0.949 | 1.1 |  |
| tpl:free:typewriter | PASS | 509416 / 509009 / 486954 | 509048 / 508718 / 486309 | 1 | 0.07 |  |
| tpl:free:wave-hello (carried, not re-swept) | PASS | 518400 / 518325 / 518387 | 518400 / 518194 / 518375 | 1 | 0.84 |  |
| tpl:free:wave-text (carried, not re-swept) | PASS | 335853 / 518259 / 518299 | 325363 / 518261 / 518329 | 0.989 | 0.73 |  |
| tpl:free:whip-pan (carried, not re-swept) | PASS | 514537 / 518400 / 518400 | 514125 / 518400 / 518400 | 0.999 | 1.13 |  |
| tpl:rve:animated-list (carried, not re-swept) | PASS | 6269 / 6242 / 6255 | 6205 / 6210 / 6202 | 1 | 16.69 |  |
| tpl:rve:animated-text (carried, not re-swept) | PASS | 1351 / 2685 / 3542 | 1367 / 2675 / 3524 | 1 | 16.37 |  |
| tpl:rve:area-chart (carried, not re-swept) | PASS | 446598 / 363811 / 516180 | 435471 / 330030 / 514852 | 0.934 | 1.52 |  |
| tpl:rve:bounce-text (carried, not re-swept) | PASS | 41763 / 41792 / 41810 | 41743 / 41741 / 41742 | 1 | 2.6 |  |
| tpl:rve:bubble-pop-text | PASS | 10944 / 11440 / 11429 | 10921 / 11349 / 11256 | 1 | 5.66 |  |
| tpl:rve:card-flip (carried, not re-swept) | PASS | 30252 / 30298 / 30299 | 29929 / 29928 / 29928 | 1 | 1.51 |  |
| tpl:rve:chart-animation (carried, not re-swept) | PASS | 449120 / 377276 / 516855 | 438253 / 344525 / 515530 | 0.937 | 1.74 |  |
| tpl:rve:cinematic-title-intro (carried, not re-swept) | PASS | 518392 / 518025 / 518154 | 518378 / 517987 / 518164 | 1 | 1.01 |  |
| tpl:rve:circular-progress (carried, not re-swept) | PASS | 3996 / 3532 / 4425 | 4055 / 3490 / 4326 | 1 | 6.53 |  |
| tpl:rve:clock-wipe (carried, not re-swept) | PASS | 425130 / 322593 / 518303 | 425289 / 310312 / 518384 | 0.986 | 0.83 |  |
| tpl:rve:comparison-chart (carried, not re-swept) | PASS | 448541 / 368034 / 516994 | 436107 / 331169 / 515707 | 0.93 | 1.67 |  |
| tpl:rve:countdown-intro (carried, not re-swept) | PASS | 517907 / 517986 / 518238 | 517912 / 517986 / 518221 | 1 | 0.35 |  |
| tpl:rve:countdown-timer (carried, not re-swept) | PASS | 518399 / 518399 / 518399 | 518400 / 518400 / 518400 | 1 | 0.34 |  |
| tpl:rve:credits-roll (carried, not re-swept) | PASS | 518399 / 518356 / 518353 | 518400 / 518232 / 518339 | 1 | 0.4 |  |
| tpl:rve:cross-dissolve (carried, not re-swept) | PASS | 518359 / 518237 / 518327 | 518362 / 518257 / 518344 | 1 | 0.36 |  |
| tpl:rve:donut-chart (carried, not re-swept) | PASS | 449196 / 367294 / 517219 | 436750 / 330260 / 515895 | 0.931 | 1.78 |  |
| tpl:rve:fade-through-black (carried, not re-swept) | PASS | 517694 / 518400 / 518286 | 517478 / 518400 / 518254 | 1 | 0.67 |  |
| tpl:rve:film-burn (carried, not re-swept) | PASS | 517792 / 489615 / 427628 | 517252 / 488315 / 389530 | 0.962 | 1.82 |  |
| tpl:rve:floating-bubble-text | WEAK | 13537 / 13540 / 13544 | 13531 / 13534 / 13531 | 1 | 63.56 | part of it looks different in the downloaded video (up to about 91% of the animation area differs from the preview). |
| tpl:rve:gallery-grid (carried, not re-swept) | PASS | 518388 / 518384 / 518395 | 518392 / 518382 / 518400 | 1 | 0.82 |  |
| tpl:rve:geometric-patterns (carried, not re-swept) | PASS | 259857 / 247290 / 480065 | 238773 / 251843 / 486048 | 0.988 | 0.62 |  |
| tpl:rve:gradient-shift (carried, not re-swept) | PASS | 174849 / 416566 / 518400 | 323652 / 399023 / 518400 | 0.713 | 0.98 |  |
| tpl:rve:grid-pulse (carried, not re-swept) | PASS | 518024 / 518109 / 518382 | 518108 / 518054 / 518400 | 1 | 0.39 |  |
| tpl:rve:image-carousel | PASS | 518391 / 518217 / 518400 | 518392 / 518391 / 518400 | 1 | 0.55 |  |
| tpl:rve:image-comparison-slider (carried, not re-swept) | PASS | 497459 / 404641 / 324763 | 503367 / 408681 / 334814 | 0.981 | 0.78 |  |
| tpl:rve:image-zoom-reveal (carried, not re-swept) | PASS | 518400 / 518399 / 516889 | 516124 / 516120 / 516145 | 1 | 1.18 |  |
| tpl:rve:iris-transition (carried, not re-swept) | PASS | 389033 / 488763 / 518312 | 392762 / 494318 / 518384 | 0.994 | 0.78 |  |
| tpl:rve:letterbox-reveal | PASS | 518141 / 518237 / 518254 | 518170 / 518243 / 518249 | 1 | 0.31 |  |
| tpl:rve:line-chart (carried, not re-swept) | PASS | 449053 / 376848 / 516141 | 438275 / 343987 / 514886 | 0.936 | 1.53 |  |
| tpl:rve:liquid-wave (carried, not re-swept) | PASS | 515690 / 516038 / 518400 | 515575 / 515974 / 518400 | 1 | 0.57 |  |
| tpl:rve:logo-fade-reveal (carried, not re-swept) | PASS | 517026 / 517510 / 518313 | 516908 / 517446 / 518296 | 1 | 0.44 |  |
| tpl:rve:logo-glitch-reveal (carried, not re-swept) | PASS | 518301 / 517001 / 518316 | 518304 / 516893 / 518297 | 1 | 0.4 |  |
| tpl:rve:logo-scale-rotate (carried, not re-swept) | PASS | 518258 / 518067 / 518320 | 518223 / 518146 / 518352 | 1 | 0.41 |  |
| tpl:rve:logo-spin-reveal (carried, not re-swept) | PASS | 518368 / 517766 / 518310 | 518377 / 517391 / 518297 | 1 | 0.48 |  |
| tpl:rve:logo-typewriter | PASS | 518393 / 518352 / 518364 | 518397 / 518362 / 518361 | 1 | 0.36 |  |
| tpl:rve:lower-third (carried, not re-swept) | PASS | 390886 / 323014 / 515210 | 379399 / 281905 / 502134 | 0.938 | 1.05 |  |
| tpl:rve:masonry-gallery (carried, not re-swept) | PASS | 517960 / 518384 / 518396 | 518390 / 518382 / 518400 | 1 | 0.89 |  |
| tpl:rve:matrix-rain (carried, not re-swept) | PASS | 487372 / 518250 / 518391 | 484748 / 518399 / 518400 | 1 | 1.17 |  |
| tpl:rve:morph-transition (carried, not re-swept) | PASS | 518265 / 518224 / 518327 | 518305 / 518209 / 518320 | 1 | 0.37 |  |
| tpl:rve:notification-pop (carried, not re-swept) | PASS | 377800 / 302823 / 512685 | 365249 / 268155 / 500574 | 0.945 | 1.16 |  |
| tpl:rve:particle-explosion (carried, not re-swept) | PASS | 6115 / 5675 / 4733 | 6462 / 6017 / 5089 | 1 | 9.41 |  |
| tpl:rve:photo-stack (carried, not re-swept) | PASS | 518391 / 518339 / 518339 | 518393 / 518342 / 518337 | 1 | 0.45 |  |
| tpl:rve:picture-in-picture (carried, not re-swept) | PASS | 344221 / 300924 / 511181 | 309148 / 266213 / 509447 | 0.965 | 0.65 |  |
| tpl:rve:pie-chart (carried, not re-swept) | PASS | 449302 / 367727 / 517277 | 436822 / 330390 / 515983 | 0.93 | 1.55 |  |
| tpl:rve:polaroid-frame (carried, not re-swept) | PASS | 518400 / 518382 / 518388 | 518385 / 518327 / 518326 | 1 | 0.42 |  |
| tpl:rve:popping-text (carried, not re-swept) | PASS | 4406 / 7051 / 7030 | 4329 / 7076 / 7055 | 1 | 14.47 |  |
| tpl:rve:progress-bars (carried, not re-swept) | PASS | 446882 / 364937 / 514244 | 433541 / 326388 / 512931 | 0.925 | 1.51 |  |
| tpl:rve:progress-steps (carried, not re-swept) | PASS | 387436 / 317633 / 515054 | 375243 / 278398 / 501975 | 0.939 | 1.17 |  |
| tpl:rve:pulsing-text (carried, not re-swept) | PASS | 5260 / 5569 / 5591 | 5941 / 6368 / 6119 | 0.992 | 10.43 |  |
| tpl:rve:push-transition (carried, not re-swept) | PASS | 162455 / 374854 / 518313 | 179041 / 368534 / 518384 | 0.956 | 0.89 |  |
| tpl:rve:quote-card (carried, not re-swept) | PASS | 518274 / 518001 / 518032 | 518281 / 518129 / 518176 | 1 | 0.49 |  |
| tpl:rve:rotating-carousel | PASS | 374221 / 301206 / 497530 | 361635 / 266772 / 484672 | 0.943 | 1.02 |  |
| tpl:rve:slide-text | PASS | 1972 / 1976 / 1972 | 1908 / 1883 / 1872 | 1 | 28.59 |  |
| tpl:rve:sound-wave (carried, not re-swept) | PASS | 14103 / 14293 / 14163 | 14638 / 14726 / 14694 | 0.995 | 7.23 |  |
| tpl:rve:spotlight-reveal (carried, not re-swept) | PASS | 517405 / 389966 / 518314 | 517909 / 377764 / 518320 | 0.966 | 0.87 |  |
| tpl:rve:stat-counter (carried, not re-swept) | PASS | 449321 / 359441 / 517342 | 436430 / 307943 / 516013 | 0.902 | 1.5 |  |
| tpl:rve:subscribe-reminder (carried, not re-swept) | PASS | 518239 / 517957 / 518012 | 518251 / 517993 / 518010 | 1 | 0.38 |  |
| tpl:rve:text-highlight | PASS | 387557 / 317891 / 515215 | 375407 / 280791 / 502155 | 0.94 | 1.09 |  |
| tpl:rve:title-split (carried, not re-swept) | PASS | 516466 / 517775 / 518043 | 514010 / 517816 / 518397 | 1 | 0.98 |  |
| tpl:rve:typewriter-subtitle (carried, not re-swept) | PASS | 700 / 1652 / 1384 | 694 / 1676 / 1396 | 1 | 9.65 |  |
| tpl:rve:vignette-pulse (carried, not re-swept) | PASS | 518217 / 518170 / 518227 | 518320 / 518208 / 518228 | 1 | 0.85 |  |
| tpl:rve:zoom-through (carried, not re-swept) | PASS | 518167 / 517664 / 518325 | 518227 / 518000 / 518354 | 1 | 0.46 |  |
| tpl:video:BarChartRace | PASS | 518400 / 518133 / 517133 | 518400 / 518218 / 517167 | 1 | 0.41 |  |
| tpl:video:CaptionedShort (carried, not re-swept) | PASS | 518347 / 515101 / 515366 | 518335 / 514747 / 515209 | 1 | 2.01 |  |
| tpl:video:KineticText | PASS | 518400 / 518270 / 518230 | 518400 / 518275 / 518209 | 1 | 1.07 |  |
| tpl:video:LineChartDraw (carried, not re-swept) | PASS | 518400 / 518190 / 518076 | 518400 / 518196 / 518098 | 1 | 0.31 |  |
| tpl:video:LogoIntro (carried, not re-swept) | PASS | 518400 / 518400 / 518400 | 518400 / 518400 / 518400 | 1 | 0.64 |  |
| tpl:video:LowerThirds (carried, not re-swept) | PASS | 518400 / 518339 / 518302 | 518400 / 518318 / 518295 | 1 | 1.07 |  |
| tpl:video:PromoTemplate (carried, not re-swept) | PASS | 518400 / 518300 / 518202 | 518400 / 518249 / 518190 | 1 | 0.55 |  |
| transitions-blur | PASS | 518243 / 518056 / 518096 | 518289 / 518171 / 518127 | 1 | 0.85 |  |
| transitions-cover | PASS | 97281 / 348919 / 517987 | 75636 / 311699 / 517519 | 0.955 | 1.53 |  |
| transitions-destruction | PASS | 518175 / 517952 / 517987 | 518192 / 518098 / 518057 | 1 | 0.94 |  |
| transitions-dissolve | PASS | 518186 / 517971 / 517977 | 518222 / 518109 / 518052 | 1 | 0.91 |  |
| transitions-distortion | PASS | 518371 / 517965 / 517924 | 518395 / 517958 / 517972 | 1 | 0.57 |  |
| transitions-grid | PASS | 518372 / 518100 / 518067 | 518395 / 518147 / 518119 | 1 | 0.51 |  |
| transitions-light | PASS | 97296 / 349186 / 518109 | 75634 / 311646 / 517606 | 0.954 | 1.57 |  |
| transitions-mechanical | PASS | 518146 / 517956 / 518008 | 518191 / 518087 / 518060 | 1 | 0.94 |  |
| transitions-other | PASS | 518220 / 518018 / 518069 | 518282 / 518168 / 518128 | 1 | 0.88 |  |
| transitions-push | PASS | 518203 / 518022 / 518065 | 518273 / 518154 / 518105 | 1 | 0.86 |  |
| transitions-radial | PASS | 517771 / 518075 / 518075 | 518197 / 518147 / 518168 | 1 | 0.89 |  |
| transitions-scale | PASS | 518210 / 518015 / 518046 | 518240 / 518128 / 518103 | 1 | 0.89 |  |
| typewriter | PASS | 518400 / 518176 / 518087 | 518400 / 518233 / 518150 | 1 | 4 |  |
| typing-indicator | PASS | 1843 / 1617 / 1840 | 1851 / 1800 / 1828 | 1 | 2.02 |  |
| ui-3d-reveal | PASS | 518313 / 518400 / 468269 | 518315 / 518400 / 469256 | 1 | 1.3 |  |
| us-map | PASS | 276561 / 298977 / 512375 | 237403 / 285535 / 508736 | 0.953 | 1.03 |  |
| us-map-bubble | PASS | 276595 / 204773 / 502007 | 237516 / 197286 / 497015 | 0.954 | 1.38 |  |
| us-map-flow | PASS | 226165 / 229133 / 428829 | 200243 / 219823 / 425180 | 0.963 | 0.95 |  |
| us-map-hex | PASS | 276805 / 279198 / 512057 | 237493 / 266825 / 508469 | 0.954 | 1.17 |  |
| vfx-anamorphic-flare | PASS | 517992 / 518043 / 518186 | 517922 / 518130 / 518305 | 1 | 1.08 |  |
| week-in-merges | PASS | 233280 / 233087 / 232985 | 233280 / 233143 / 233033 | 1 | 0.79 |  |
| whip-pan | PASS | 507194 / 189718 / 517681 | 502872 / 194215 / 517924 | 0.996 | 3.15 |  |
| world-map | PASS | 278039 / 276124 / 507128 | 240401 / 264515 / 503576 | 0.965 | 0.71 |  |
| x-post | PASS | 71051 / 74921 / 85264 | 70948 / 73508 / 84520 | 0.994 | 5.32 |  |
| yt-circle-pointer | PASS | 518400 / 518400 / 518400 | 518400 / 518400 / 518400 | 1 | 1.4 |  |
| yt-feather-highlight | PASS | 518400 / 518400 / 518400 | 518400 / 518400 / 518400 | 1 | 1.69 |  |
| yt-lcd-background | PASS | 518400 / 518400 / 518400 | 518400 / 517501 / 517595 | 1 | 12.52 |  |
| yt-logo-intro | PASS | 518400 / 518317 / 518324 | 518400 / 518278 / 518234 | 1 | 0.67 |  |
| yt-lower-third | PASS | 21562 / 21494 / 21449 | 21569 / 21500 / 21474 | 1 | 2.18 |  |
| yt-prism-title | WEAK | 30008 / 28726 / 29630 | 29673 / 28344 / 29230 | 1 | 33.5 | part of it looks different in the downloaded video (up to about 63% of the animation area differs from the preview). |
| zoom-through-transition | WEAK | 517269 / 518400 / 518400 | 516556 / 518400 / 500958 | 1 | 17.04 | part of it looks different in the downloaded video (up to about 41% of the animation area differs from the preview). |
