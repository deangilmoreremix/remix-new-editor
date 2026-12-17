# Library animation verification (mg:, rui:, tpl: and HyperFrames)

Generated 2026-12-17 by `docs/remotion-upgrade/harness/libverify.mjs` + `libverify-merge.mjs`. libverify.mjs: export (exportPersonalizedVideo -> addLibraryAnimationsToVideo, 1080p, 3 s) decoded with ffmpeg vs the production LibraryAnimationsLayer preview frame, at 0.8 / 1.6 / 2.4 s, compared at 960x540 against the background alone.

| kind | items | PASS | WEAK | FAIL |
|---|---|---|---|---|
| mg | 232 | 195 | 31 | 6 |
| rui | 168 | 145 | 22 | 1 |
| tpl | 118 | 107 | 11 | 0 |
| hf | 147 | 111 | 36 | 0 |

Per item (id, status, export changed px / preview changed px at 0.8 s and 1.6 s and 2.4 s (960x540, threshold 40), parity = worst coverage, max union MAD = mean abs difference over the drawn area):

| id | status | export px (3 times) | preview px (3 times) | parity | max union MAD | note |
|---|---|---|---|---|---|---|
| ai-answer-rank | PASS | 291600 / 291513 / 291479 | 291600 / 291526 / 291446 | 1 | 0.92 |  |
| ai-chat-reveal | PASS | 164157 / 164006 / 163890 | 164160 / 164000 / 163867 | 1 | 1.36 |  |
| app-showcase | PASS | 518400 / 517473 / 516561 | 518400 / 518168 / 515949 | 1 | 1.63 |  |
| aurora-drift | WEAK | 518400 / 518400 / 518400 | 361208 / 434210 / 500433 | 0.732 | 15.48 | part of it looks different in the downloaded video (up to about 5% of the animation area differs from the preview). |
| avatar-group-hover | WEAK | 516443 / 517227 / 518334 | 516444 / 516809 / 518400 | 1 | 8.23 | part of it looks different in the downloaded video (up to about 5% of the animation area differs from the preview). |
| badge-pop | PASS | 518400 / 518400 / 518400 | 518400 / 518384 / 518380 | 1 | 1.21 |  |
| bar-chart-race | PASS | 518400 / 518089 / 517735 | 518400 / 518142 / 517846 | 1 | 1.95 |  |
| beat-accent | PASS | 518394 / 518298 / 518301 | 518400 / 518400 / 518384 | 1 | 3.1 |  |
| beat-freeze-cut | WEAK | 509265 / 480868 / 460447 | 478590 / 454555 / 423721 | 0.905 | 7.48 | part of it looks different in the downloaded video (up to about 7% of the animation area differs from the preview). |
| bottom-up-letters | PASS | 518400 / 518398 / 517856 | 518400 / 518400 / 517876 | 1 | 0.55 |  |
| camcorder-hud | PASS | 4569 / 4654 / 4775 | 4202 / 4029 / 4200 | 1 | 12.58 |  |
| camera-dolly-zoom | WEAK | 518368 / 518262 / 518267 | 516872 / 514293 / 515312 | 1 | 103.88 | part of it looks different in the downloaded video (up to about 55% of the animation area differs from the preview). |
| caret-swap | PASS | 518400 / 518346 / 518011 | 518400 / 518324 / 518268 | 1 | 3.65 |  |
| chat-message | PASS | 518381 / 518289 / 518265 | 518387 / 518363 / 518305 | 1 | 2.8 |  |
| chromatic-radial-split | PASS | 518373 / 329195 / 333496 | 518400 / 327498 / 330614 | 0.986 | 1.69 |  |
| cinematic-zoom | PASS | 518400 / 518400 / 518388 | 518400 / 518400 / 518400 | 1 | 2.11 |  |
| code-3d-extrude | PASS | 518203 / 517096 / 517224 | 518196 / 516949 / 517275 | 1 | 0.7 |  |
| code-diff | PASS | 491308 / 518275 / 517589 | 488944 / 518313 / 517301 | 0.995 | 1.37 |  |
| code-highlight | PASS | 491236 / 517387 / 517326 | 488700 / 517266 / 517122 | 0.994 | 1.58 |  |
| code-morph | PASS | 491153 / 517820 / 517864 | 488892 / 517881 / 517915 | 0.995 | 1.85 |  |
| code-scroll | WEAK | 490670 / 516111 / 515635 | 488406 / 516054 / 516330 | 0.995 | 6.48 | part of it looks different in the downloaded video (up to about 7% of the animation area differs from the preview). |
| code-shader-dissolve | PASS | 517999 / 507555 / 514316 | 517970 / 505100 / 517121 | 1 | 2.71 |  |
| code-slice-hero | WEAK | 518400 / 518400 / 518400 | 518400 / 518093 / 517494 | 1 | 18.9 | part of it looks different in the downloaded video (up to about 10% of the animation area differs from the preview). |
| code-snippet-apple-terminal-pro | PASS | 518400 / 518363 / 518134 | 518400 / 518368 / 518152 | 1 | 0.2 |  |
| code-typing | PASS | 491134 / 518121 / 518042 | 488918 / 518111 / 518102 | 0.995 | 0.83 |  |
| conic-progress-ring | WEAK | 4549 / 6225 / 6221 | 2364 / 2364 / 25585 | 0.065 | 163.96 | the downloaded video shows a different amount of the animation than the preview. |
| cross-warp-morph | PASS | 518400 / 518275 / 422050 | 518400 / 518400 / 507532 | 0.857 | 2.01 |  |
| cursor-drag-drop | WEAK | 237735 / 240761 / 237309 | 237747 / 237146 / 237210 | 0.987 | 10.44 | part of it looks different in the downloaded video (up to about 6% of the animation area differs from the preview). |
| cut-the-curve | PASS | 510461 / 0 / 0 | 475509 / 383038 / 434380 | 0.951 | 6.69 |  |
| data-chart | PASS | 518400 / 516519 / 516285 | 518400 / 516573 / 516473 | 1 | 2.36 |  |
| decision-tree | WEAK | 518400 / 515814 / 515763 | 518400 / 518400 / 518400 | 1 | 2.61 | part of it looks different in the downloaded video (up to about 3% of the animation area differs from the preview). |
| domain-warp-dissolve | PASS | 445516 / 506483 / 517383 | 502654 / 511201 / 517763 | 0.907 | 2.79 |  |
| flash-through-white | PASS | 518281 / 517552 / 517496 | 518386 / 517698 / 517712 | 1 | 2.18 |  |
| flowchart | PASS | 518400 / 515814 / 515766 | 518400 / 517187 / 517081 | 1 | 1.3 |  |
| flowchart-vertical | PASS | 164160 / 164159 / 164158 | 164160 / 164160 / 164160 | 1 | 1.78 |  |
| gallery-tunnel | PASS | 518110 / 516298 / 510004 | 517985 / 516405 / 509842 | 1 | 0.46 |  |
| glitch | PASS | 518086 / 327471 / 326242 | 518400 / 326272 / 325946 | 0.999 | 1.66 |  |
| gooey-split | PASS | 518400 / 518400 / 518400 | 518400 / 518400 / 518400 | 1 | 4.22 |  |
| halftone-field | PASS | 517855 / 517102 / 516252 | 517819 / 517488 / 516902 | 1 | 5.44 |  |
| hw-arrow | WEAK | 194389 / 17281 / 513161 | 214597 / 19883 / 514946 | 0.79 | 9.41 | part of it looks different in the downloaded video (up to about 10% of the animation area differs from the preview). |
| hw-box-label | WEAK | 518400 / 512180 / 253053 | 518400 / 499933 / 237639 | 0.901 | 5.44 | part of it looks different in the downloaded video (up to about 9% of the animation area differs from the preview). |
| hw-frame | WEAK | 518400 / 518367 / 518351 | 454392 / 398620 / 402464 | 0.791 | 18.43 | part of it looks different in the downloaded video (up to about 32% of the animation area differs from the preview). |
| hw-path-text | WEAK | 22300 / 22630 / 22710 | 779 / 3079 / 5720 | 0.226 | 82.78 | the downloaded video shows a different amount of the animation than the preview. |
| hw-scribble-transition | WEAK | 118429 / 119024 / 119636 | 458951 / 304376 / 0 | 0.385 | 133.92 | the downloaded video shows a different amount of the animation than the preview. |
| hw-text-cloud | WEAK | 24690 / 24726 / 24746 | 1292 / 25084 / 24881 | 0.158 | 211.41 | the downloaded video shows a different amount of the animation than the preview. |
| hw-title | WEAK | 7945 / 8162 / 8276 | 6253 / 6399 / 6667 | 0.314 | 120.24 | the downloaded video shows a different amount of the animation than the preview. |
| hw-write-title | WEAK | 385 / 1051 / 1636 | 408 / 1138 / 1739 | 1 | 207.07 | part of it looks different in the downloaded video (up to about 100% of the animation area differs from the preview). |
| icon-morph-beat | WEAK | 3259 / 2646 / 5689 | 18563 / 6539 / 7975 | 0.247 | 87.55 | the downloaded video shows a different amount of the animation than the preview. |
| input-feedback | PASS | 518400 / 518271 / 518199 | 518400 / 518268 / 518213 | 1 | 0.48 |  |
| instagram-follow | PASS | 10024 / 8876 / 8710 | 9911 / 8692 / 8800 | 1 | 5.08 |  |
| locked-nucleus-orbit | PASS | 513128 / 512930 / 513545 | 514626 / 513939 / 514608 | 1 | 1.36 |  |
| logo-outro | PASS | 518397 / 518373 / 518243 | 518390 / 518318 / 518194 | 1 | 2.32 |  |
| lower-third-bild | PASS | 25026 / 24578 / 24806 | 25163 / 24944 / 24950 | 1 | 4.82 |  |
| lt-accent-underline | PASS | 4649 / 5023 / 5167 | 4414 / 4562 / 4826 | 1 | 13.77 |  |
| lt-bold-block | PASS | 17696 / 17627 / 17825 | 17696 / 17623 / 17606 | 1 | 2.15 |  |
| lt-clean-bar | PASS | 12910 / 12856 / 12840 | 12911 / 12865 / 12854 | 1 | 1.43 |  |
| lt-color-block | PASS | 14467 / 14290 / 14533 | 14666 / 14280 / 14426 | 1 | 3.86 |  |
| lt-dark-card | PASS | 13182 / 13532 / 14054 | 13051 / 13533 / 13958 | 1 | 1.63 |  |
| lt-kicker-name | WEAK | 6588 / 6961 / 7147 | 6613 / 6546 / 6870 | 1 | 13.61 | part of it looks different in the downloaded video (up to about 6% of the animation area differs from the preview). |
| lt-mask-reveal | PASS | 3536 / 3683 / 3758 | 3341 / 3509 / 3601 | 1 | 20.11 |  |
| lt-neon-border | PASS | 46921 / 46032 / 45683 | 46278 / 45910 / 45532 | 1 | 1.22 |  |
| lt-side-rule | PASS | 3929 / 4447 / 4529 | 3755 / 3987 / 4241 | 1 | 14.14 |  |
| lt-soft-pill | PASS | 10240 / 10192 / 10190 | 10250 / 10196 / 10193 | 1 | 1.08 |  |
| lt-stack-bars | PASS | 9999 / 10358 / 10332 | 9977 / 9914 / 9900 | 1 | 3.34 |  |
| macos-notification | PASS | 10111 / 9735 / 10050 | 9939 / 9472 / 10160 | 1 | 5.35 |  |
| magnetic-cursor | WEAK | 31908 / 31895 / 31869 | 31970 / 31467 / 31448 | 1 | 33.39 | part of it looks different in the downloaded video (up to about 18% of the animation area differs from the preview). |
| matrix-decode | PASS | 518086 / 517610 / 515768 | 515484 / 517518 / 518203 | 0.999 | 1.53 |  |
| menu-morph | PASS | 518400 / 518335 / 518259 | 518400 / 518259 / 518214 | 1 | 1.35 |  |
| mg:0273f371-8c99-4d7f-b51e-096edd9d2188 | PASS | 518400 / 518400 / 518375 | 518400 / 518400 / 518400 | 1 | 0.97 |  |
| mg:0280ff3f-b1af-498b-9069-b849929f8df9 | PASS | 152886 / 152632 / 152781 | 153860 / 152614 / 152578 | 1 | 2.47 |  |
| mg:033ce93d-219c-4100-9b53-83adf2e19d39 | PASS | 518400 / 77255 / 433262 | 518400 / 81844 / 433944 | 0.984 | 4.57 |  |
| mg:0371e3ac-0449-4e8d-a5df-c758ccdbba44 | PASS | 518399 / 516351 / 516315 | 518400 / 516341 / 516310 | 1 | 1.74 |  |
| mg:03decebd-7066-4257-b21c-250151c5c8d2 | PASS | 221824 / 221814 / 214246 | 221811 / 221831 / 214625 | 1 | 2.69 |  |
| mg:05ae4e10-0bf7-4611-bd7e-135b9e2c8ee9 | PASS | 133139 / 132150 / 131331 | 134119 / 133109 / 130615 | 1 | 2.14 |  |
| mg:081855a7-161d-47fe-af5a-cd450e1cd8b5 | PASS | 518400 / 518157 / 517761 | 518400 / 518157 / 517802 | 1 | 1.34 |  |
| mg:08aeec62-dffe-4973-b1da-b9bddd492d63 | PASS | 5351 / 10183 / 10176 | 5386 / 10233 / 10209 | 1 | 18.95 |  |
| mg:0d0b9a79-bcc9-4c55-82f3-5a12a2a2a6ce | PASS | 185220 / 267086 / 342414 | 176468 / 234961 / 373394 | 0.892 | 4.02 |  |
| mg:0d6f793e-8501-479e-bd78-f75dc32fb0aa | WEAK | 4250 / 8313 / 13676 | 4017 / 7865 / 12512 | 1 | 22.17 | part of it looks different in the downloaded video (up to about 16% of the animation area differs from the preview). |
| mg:0f42b597-2b83-4e6c-9a7b-19f9b0b0ef98 | PASS | 518400 / 518400 / 516571 | 518400 / 518400 / 518152 | 1 | 1.01 |  |
| mg:10d5638b-dc0f-4362-8cf8-f6bb14340331 | PASS | 42829 / 42588 / 42436 | 43126 / 42932 / 42790 | 1 | 7.73 |  |
| mg:14209866-efb6-4b54-bead-d8927d9bdf75 | PASS | 148796 / 146522 / 146270 | 150377 / 150258 / 148353 | 1 | 3.56 |  |
| mg:145263b5-d513-4612-80fd-db56effa77f8 | PASS | 518400 / 518343 / 517504 | 518400 / 518338 / 518065 | 1 | 1.57 |  |
| mg:17a91a44-4a0d-42c3-a0fa-f9a7d0613fe5 | FAIL | 0 / 0 / 0 | 21537 / 74860 / 92294 |  |  | it is missing from the downloaded video. |
| mg:19f4b9ff-8768-4c87-8e94-a5e5a9569cd7 | PASS | 518400 / 518295 / 517899 | 518400 / 518288 / 518094 | 1 | 6.97 |  |
| mg:1a4cd0c3-ba36-4457-8428-49e57c61292f | WEAK | 518400 / 517595 / 517032 | 518400 / 517587 / 517028 | 1 | 19.77 | part of it looks different in the downloaded video (up to about 17% of the animation area differs from the preview). |
| mg:1afea496-4002-4a6e-9a22-2e8da948f086 | PASS | 518400 / 518351 / 518128 | 518324 / 518201 / 518149 | 1 | 3.38 |  |
| mg:1b06459e-b43f-4a46-9e0f-dd3f67202373 | PASS | 129288 / 129121 / 129218 | 130140 / 129127 / 129183 | 1 | 0.58 |  |
| mg:1b401c0b-0bd3-47e0-a64f-93f470e2fb6c | PASS | 517642 / 518263 / 518337 | 517699 / 518332 / 518399 | 1 | 1.15 |  |
| mg:1bdbddfd-60bc-4fb3-ab57-c8a6427777ae | PASS | 6320 / 8303 / 0 | 6320 / 8189 / 0 | 1 | 6.3 |  |
| mg:1c49b2f1-3dce-4953-afd1-674ae0a285e8 | PASS | 516355 / 516250 / 517570 | 516223 / 516170 / 518124 | 1 | 1.21 |  |
| mg:1d52fd05-95dc-4cee-b7ea-4ffff59b6f2d | PASS | 518400 / 518400 / 518400 | 518400 / 518400 / 518400 | 1 | 2.32 |  |
| mg:1ed40a68-6303-427a-94f9-5197a0af7869 | PASS | 195846 / 191882 / 191757 | 195042 / 190167 / 189994 | 1 | 2.07 |  |
| mg:200c97a4-3958-4074-ba27-1080eb91a5ce | PASS | 518400 / 508860 / 497890 | 518400 / 504516 / 492367 | 0.994 | 3.44 |  |
| mg:2063446e-f68f-4284-ae99-aefd13bd4824 | FAIL |  |  |  |  | the video export did not finish within the test time limit. |
| mg:207da43b-d3e8-4f05-81b9-25fbe97c50f4 | PASS | 515895 / 514984 / 514932 | 515210 / 514899 / 514989 | 1 | 1.4 |  |
| mg:23f4a551-32fa-4cf7-ae35-abaa9c3d093c | PASS | 2097 / 5018 / 7745 | 2153 / 5309 / 8226 | 1 | 19.2 |  |
| mg:243aa8dd-9cd9-41ac-8972-05d2e505f036 | PASS | 518400 / 518216 / 516339 | 518400 / 518180 / 516318 | 1 | 1.33 |  |
| mg:264faf42-2010-4812-94c6-b3c389204815 | PASS | 518400 / 518400 / 518400 | 518400 / 518400 / 518400 | 1 | 2.29 |  |
| mg:26c175c6-f05d-4370-913a-c63b15b05314 | PASS | 514010 / 513932 / 517974 | 513981 / 513903 / 518400 | 1 | 1.12 |  |
| mg:2995a5a5-7240-4c9a-8528-c167b8dce239 | PASS | 181071 / 182815 / 182333 | 181239 / 183669 / 182369 | 1 | 3.57 |  |
| mg:29c9bddc-0e29-4665-bc2a-bf966aeaac6b | PASS | 518400 / 518400 / 516693 | 518400 / 518400 / 515710 | 1 | 0.68 |  |
| mg:2b8c54b0-3429-481b-8dcd-dbbe3acd8f03 | WEAK | 16010 / 114483 / 122695 | 14966 / 112701 / 122522 | 1 | 16.98 | part of it looks different in the downloaded video (up to about 21% of the animation area differs from the preview). |
| mg:2c38ab81-0d44-485f-9981-a3e36ef785b6 | PASS | 518400 / 518400 / 518400 | 518400 / 518400 / 518400 | 1 | 1.43 |  |
| mg:2e4c55aa-3c66-49b9-9b24-bd85d03e58a4 | PASS | 429599 / 425209 / 426373 | 429219 / 424929 / 426253 | 1 | 1.18 |  |
| mg:30ff329c-f4cc-49cf-afae-8c98299039f5 | PASS | 13116 / 22880 / 32323 | 11421 / 20704 / 27404 | 0.995 | 6.94 |  |
| mg:323a20f6-e2d2-4efb-8053-ec3e315fc6ec | PASS | 392486 / 445535 / 508758 | 424065 / 484031 / 514002 | 0.916 | 5.6 |  |
| mg:32da30ba-83e3-43df-94f6-0f62e996a815 | PASS | 517373 / 516593 / 515710 | 517377 / 516531 / 515348 | 1 | 1.02 |  |
| mg:33e13fa9-76d1-4483-94dc-e3f1217c0f1f | PASS | 518400 / 518400 / 518359 | 518400 / 518400 / 518400 | 1 | 1.44 |  |
| mg:34151422-9674-4a31-a2a7-ade3932e0aef | PASS | 518400 / 517642 / 517143 | 518400 / 517833 / 517273 | 1 | 1.46 |  |
| mg:347681ff-bc76-452c-814b-4e82d4e5d255 | PASS | 518400 / 517326 / 518400 | 518400 / 518148 / 518400 | 1 | 0.99 |  |
| mg:3515f6e1-019d-408d-9396-59cdea42abb1 | PASS | 428343 / 427274 / 427709 | 431364 / 429939 / 430654 | 1 | 0.68 |  |
| mg:3554d937-05c5-4ffb-835d-aa8db1a48ace | WEAK | 351969 / 351922 / 352667 | 397098 / 398015 / 399690 | 0.874 | 36.63 | part of it looks different in the downloaded video (up to about 18% of the animation area differs from the preview). |
| mg:364c0562-4e3a-4ca6-8f1a-7be3f582d73c | PASS | 518400 / 53335 / 512676 | 518400 / 46172 / 512401 | 0.982 | 8.31 |  |
| mg:366dffd3-b6f4-4e47-a05c-37921e5b2852 | PASS | 518400 / 518339 / 518182 | 518400 / 518339 / 518248 | 1 | 5.38 |  |
| mg:388494bf-f1c7-4031-add5-0bb27c2f0b4a | PASS | 518400 / 518400 / 518400 | 518400 / 518400 / 518400 | 1 | 3.32 |  |
| mg:38bd86e5-2f30-46f7-ade8-1a9711220f0d | WEAK | 518400 / 517848 / 517314 | 518400 / 515143 / 514874 | 1 | 70.77 | part of it looks different in the downloaded video (up to about 89% of the animation area differs from the preview). |
| mg:3cc81aaa-2429-4be0-acc1-5e39dd946836 | PASS | 518400 / 518400 / 517434 | 518400 / 518400 / 517282 | 1 | 1.03 |  |
| mg:3ce620cb-4199-45cc-984a-6cefe31727c2 | PASS | 518400 / 511689 / 516828 | 518400 / 511727 / 517221 | 1 | 4.49 |  |
| mg:3dde3474-65a5-4e46-b8f4-9717bc3fbf21 | PASS | 6636 / 11859 / 11926 | 6732 / 11791 / 11790 | 1 | 12.56 |  |
| mg:3e399f3e-d0f3-4bfd-a4e7-304f32d0dfd9 | PASS | 518400 / 516817 / 516749 | 518400 / 516790 / 516719 | 1 | 1.23 |  |
| mg:3f1510e3-5908-46ac-87f4-1714a57671f0 | PASS | 518400 / 516648 / 515573 | 518400 / 516810 / 516106 | 1 | 1.16 |  |
| mg:408fe497-5d7c-4301-b0dc-008fa2a0fcf2 | PASS | 518400 / 518199 / 477761 | 518400 / 518312 / 490863 | 0.97 | 5.54 |  |
| mg:4103210c-e3ee-4589-8626-307036bc61a3 | PASS | 518400 / 518400 / 518400 | 518400 / 518400 / 518400 | 1 | 0.77 |  |
| mg:4109203d-775b-4a3c-8f35-7f5a53e1a7b6 | PASS | 518400 / 517302 / 516412 | 518400 / 517523 / 516016 | 1 | 1.55 |  |
| mg:435ca688-a7aa-4b5a-ac7b-d6994b2cbe36 | PASS | 28420 / 27636 / 27731 | 28555 / 27816 / 27931 | 1 | 5.71 |  |
| mg:442ab610-d550-44e7-901a-aa5d23fef8a9 | WEAK | 23506 / 23227 / 23598 | 332952 / 332787 / 332739 | 0.116 | 200.12 | the downloaded video shows a different amount of the animation than the preview. |
| mg:4444d0ce-ac02-4831-ad25-dd90b6aea350 | PASS | 518370 / 518246 / 518167 | 518343 / 518250 / 518036 | 1 | 1.6 |  |
| mg:452d340f-f4f4-4747-bec6-018cf639d10e | WEAK | 518400 / 61582 / 509604 | 518400 / 65040 / 513181 | 0.962 | 43.99 | part of it looks different in the downloaded video (up to about 55% of the animation area differs from the preview). |
| mg:476fed54-d5de-4a5d-85ce-b9c12dc15abb | PASS | 4343 / 5646 / 5644 | 4235 / 5577 / 5564 | 1 | 6.35 |  |
| mg:4792b7a4-126f-48ac-9a0c-7dfcd9a2891b | PASS | 430142 / 430142 / 429175 | 430144 / 430144 / 429010 | 1 | 1.03 |  |
| mg:47caa17c-0e24-4447-b549-766163e8efe0 | PASS | 160207 / 162435 / 162402 | 160216 / 162411 / 162380 | 1 | 1.68 |  |
| mg:49756343-72e4-48aa-8a3d-cc66975d3435 | WEAK | 228139 / 250245 / 250774 | 230146 / 251092 / 251817 | 1 | 8.17 | part of it looks different in the downloaded video (up to about 8% of the animation area differs from the preview). |
| mg:49e0b581-862b-42fc-bb6b-a17d0c3d1668 | PASS | 518400 / 518283 / 518123 | 518400 / 518281 / 518117 | 1 | 5.6 |  |
| mg:4a1c2bc0-9798-4ef4-bbf9-0517cc5ca787 | WEAK | 405613 / 500432 / 517902 | 391934 / 513935 / 518160 | 0.747 | 16.52 | part of it looks different in the downloaded video (up to about 16% of the animation area differs from the preview). |
| mg:4de08f53-df3a-47ed-bd45-e541386b27fa | FAIL |  |  |  |  | it needs a background picture that is not in the library (its default image does not exist), so it cannot be exported as is. |
| mg:4dfa6822-7089-4908-a4e5-3e4d5720f2df | PASS | 3293 / 3300 / 3329 | 3256 / 3297 / 3314 | 1 | 6.04 |  |
| mg:5293af51-b9e1-4dab-88b9-d9a49b1dbf3a | FAIL |  |  |  |  | the video export did not finish within the test time limit. |
| mg:53dd0f34-fa25-4999-b317-5122f11d258c | WEAK | 13786 / 77121 / 79267 | 12978 / 73522 / 76414 | 1 | 26.26 | part of it looks different in the downloaded video (up to about 40% of the animation area differs from the preview). |
| mg:588b4fb1-6178-4e49-a8f9-42e947c0e4fc | WEAK | 518400 / 518316 / 517912 | 518400 / 518330 / 517842 | 1 | 18.3 | part of it looks different in the downloaded video (up to about 32% of the animation area differs from the preview). |
| mg:58b32a8f-8d9e-4521-85d6-277dfb37fd68 | PASS | 2867 / 3096 / 6665 | 2894 / 3016 / 6574 | 1 | 26.15 |  |
| mg:5957f338-1913-4571-8f5d-07304f691bec | PASS | 518400 / 518399 / 518358 | 518400 / 518400 / 518383 | 1 | 6.48 |  |
| mg:597bbdd4-06bf-4a2e-a064-76a72e303382 | PASS | 518400 / 518250 / 516144 | 518400 / 518079 / 516240 | 1 | 1.1 |  |
| mg:5a14be9d-3155-4519-b2c3-0974ee1e7006 | PASS | 2339 / 2335 / 2365 | 2232 / 2219 / 2236 | 1 | 18.47 |  |
| mg:5a3d3074-e947-454c-be17-61763d195186 | PASS | 518400 / 518197 / 517847 | 518400 / 518261 / 517878 | 1 | 4.69 |  |
| mg:5e015143-44fa-4cc4-bb04-f692e011a1ee | PASS | 517471 / 515783 / 515720 | 516930 / 515778 / 515694 | 1 | 1.15 |  |
| mg:5e58a6dd-e2f0-49bd-8377-9dd352bd2aac | PASS | 518400 / 518053 / 517330 | 518400 / 517897 / 517344 | 1 | 2.27 |  |
| mg:614fbd3c-90b1-4e2b-b52d-e78876757b4b | WEAK | 75632 / 75637 / 75638 | 75634 / 75634 / 75634 | 1 | 5.25 | part of it looks different in the downloaded video (up to about 7% of the animation area differs from the preview). |
| mg:61b838f2-a46c-4118-91e4-1c2d61e5b184 | PASS | 95239 / 86374 / 68366 | 96549 / 87662 / 69246 | 0.999 | 1.52 |  |
| mg:62cceb8b-a33f-45b0-a5ff-2a2be3fe2107 | PASS | 54757 / 69708 / 69653 | 55076 / 69759 / 70048 | 1 | 3.98 |  |
| mg:630caca9-93c5-459c-bae6-6c0bd0338124 | PASS | 518399 / 518348 / 518238 | 518400 / 518396 / 518286 | 1 | 4.22 |  |
| mg:63ea06e3-3c00-4a22-920d-5b7e8df2b21b | WEAK | 98646 / 98173 / 97697 | 98314 / 98026 / 97213 | 1 | 7.03 | part of it looks different in the downloaded video (up to about 4% of the animation area differs from the preview). |
| mg:6439d0c9-4297-4d3c-9b07-3132668de166 | PASS | 518400 / 518385 / 518112 | 518400 / 518381 / 518139 | 1 | 1.36 |  |
| mg:64a9ecbd-cf02-434f-8a36-f2567d061b18 | PASS | 53309 / 58707 / 60086 | 53242 / 58384 / 59622 | 1 | 4.39 |  |
| mg:659cd252-7419-45d5-bbf1-3f6253f12811 | PASS | 0 / 10172 / 0 | 0 / 9785 / 0 | 1 | 9.11 |  |
| mg:6cb35207-77ab-4538-8b60-9fe32f493460 | PASS | 518400 / 515478 / 517387 | 518400 / 515521 / 517804 | 1 | 1.2 |  |
| mg:6cdf1268-c279-4c5d-a540-3f59501fbe0d | PASS | 518400 / 518174 / 516844 | 518400 / 518083 / 514867 | 1 | 4.12 |  |
| mg:6ce4db2a-66d0-4c28-b869-6227800d8fa9 | PASS | 518400 / 518196 / 518122 | 518400 / 518296 / 518221 | 1 | 6.56 |  |
| mg:6d14754c-1e8a-4920-85ff-953203b42afe | PASS | 518400 / 518400 / 518400 | 518400 / 518400 / 518400 | 1 | 1.38 |  |
| mg:6d5ae7e6-e458-40ef-8633-383bfc0e8279 | PASS | 518400 / 518259 / 518026 | 518400 / 518206 / 518131 | 1 | 1.53 |  |
| mg:6d784a29-b0d8-4228-8489-b0f75bf34c0e | PASS | 501482 / 496075 / 498419 | 500403 / 495922 / 479369 | 0.978 | 3.5 |  |
| mg:6e2cda87-034d-4a76-8fd5-1f0bea0d6b00 | PASS | 518399 / 516333 / 518186 | 518400 / 516331 / 518187 | 1 | 0.94 |  |
| mg:6f06cbe0-4bd3-4382-91cd-e8d6c01a155a | PASS | 233820 / 232972 / 232781 | 233820 / 233097 / 232839 | 1 | 1.53 |  |
| mg:6fba5c4c-4003-41c3-b1ea-3482b1214293 | WEAK | 518400 / 517573 / 517482 | 518400 / 518253 / 518192 | 1 | 8.39 | part of it looks different in the downloaded video (up to about 10% of the animation area differs from the preview). |
| mg:73711b77-044d-46c6-944b-007e145e9f81 | PASS | 518011 / 515705 / 515590 | 517943 / 515482 / 515955 | 1 | 2.04 |  |
| mg:74444c9b-b846-496e-a5d9-e8e1c5887b95 | PASS | 514961 / 514751 / 518127 | 514822 / 514662 / 518228 | 1 | 1.07 |  |
| mg:751adbfe-0a1d-4d9d-97d5-21d050c75442 | WEAK | 70055 / 92413 / 91284 | 68019 / 90833 / 89908 | 1 | 10.17 | part of it looks different in the downloaded video (up to about 10% of the animation area differs from the preview). |
| mg:75dae426-6c04-4ffd-9de5-9a4c5959d87c | PASS | 518400 / 518264 / 517017 | 518400 / 518327 / 516382 | 1 | 7.11 |  |
| mg:76002b44-e277-4db9-80ca-a5c9e0cb15f3 | PASS | 518374 / 471805 / 412491 | 518311 / 471836 / 518143 | 0.81 | 3.51 |  |
| mg:77c25412-0768-4c6f-a56d-3d78b5481ff0 | WEAK | 513220 / 518400 / 518400 | 512826 / 518400 / 518400 | 0.995 | 7.74 | part of it looks different in the downloaded video (up to about 12% of the animation area differs from the preview). |
| mg:798fa1a8-771d-4c97-b900-8a9004266304 | PASS | 518400 / 516689 / 516618 | 518400 / 516679 / 516592 | 1 | 0.85 |  |
| mg:79b030e8-cd48-4065-8beb-4cd3644ab9fe | PASS | 429554 / 429551 / 429550 | 429210 / 429210 / 429210 | 1 | 0.79 |  |
| mg:7c576ae9-ee31-4727-ad3b-b71891bc3e21 | PASS | 518400 / 518347 / 518151 | 518400 / 518326 / 518099 | 1 | 1.36 |  |
| mg:7c8eb54a-f237-4334-b6ba-c55421c3d35a | PASS | 241683 / 240324 / 240142 | 242131 / 239323 / 239615 | 1 | 2.8 |  |
| mg:7d205758-dac2-4df5-9735-7ad781d792af | PASS | 518400 / 518304 / 518138 | 518400 / 518317 / 518146 | 1 | 2.01 |  |
| mg:7e255237-89e4-40c7-b7f2-bc9c6acfb934 | PASS | 518400 / 518186 / 517361 | 518400 / 518245 / 517644 | 1 | 1.46 |  |
| mg:7e87da3a-f175-4c83-bf8b-e59e4ba24269 | PASS | 518400 / 518400 / 515319 | 518400 / 518400 / 517793 | 1 | 1.41 |  |
| mg:7e9f53fa-3036-47a6-a27f-48acf2e49e48 | PASS | 518400 / 518326 / 517788 | 518400 / 518298 / 517868 | 1 | 1.05 |  |
| mg:7ec411f4-9c96-49b5-86b1-1685a81b7d82 | PASS | 518400 / 518321 / 515831 | 518400 / 518400 / 517580 | 1 | 7.72 |  |
| mg:7ef378f4-bbee-4529-8e79-30d5591e3017 | PASS | 518400 / 518143 / 517756 | 518400 / 518153 / 517819 | 1 | 0.5 |  |
| mg:7f1570f1-c211-4143-b15d-76849729d786 | PASS | 487680 / 518390 / 518385 | 487680 / 518385 / 518374 | 1 | 0.16 |  |
| mg:7fa3108f-346f-42ba-b707-b15e8282fe6e | PASS | 210759 / 221838 / 221201 | 211321 / 221798 / 221515 | 1 | 2.51 |  |
| mg:82876903-b57c-44dd-95cf-e5482749b399 | PASS | 518400 / 518249 / 518254 | 518400 / 518305 / 518230 | 1 | 2.61 |  |
| mg:82a91144-3342-4599-8fc0-a0b02f5d3933 | PASS | 518400 / 518000 / 518237 | 518400 / 518400 / 518360 | 1 | 1.22 |  |
| mg:82cf935e-d02a-496b-bad3-12a3876328a9 | PASS | 518400 / 518400 / 518400 | 518400 / 518400 / 518400 | 1 | 3.33 |  |
| mg:8303fddb-dba0-474b-a1cc-58f40728482b | PASS | 390126 / 384512 / 383454 | 390196 / 384776 / 382947 | 1 | 2.43 |  |
| mg:83a77388-8670-4df0-bd5e-b4e3b59c92ce | PASS | 430143 / 429816 / 429561 | 430144 / 429884 / 429695 | 1 | 0.55 |  |
| mg:847102e7-ec7f-4c4c-ad8a-f015f5b31fc7 | PASS | 518400 / 518246 / 518193 | 518400 / 518400 / 518381 | 1 | 1.1 |  |
| mg:847b9656-7989-42c6-ab6a-87a8efe0a20a | PASS | 518400 / 518388 / 518137 | 518400 / 518382 / 518068 | 1 | 0.77 |  |
| mg:85d7e708-1806-4f49-9bf2-f6e078f54129 | PASS | 518400 / 518254 / 516542 | 518400 / 518400 / 515703 | 1 | 1.41 |  |
| mg:86b95e5b-18d1-4074-9dbc-22229237a8ee | PASS | 518382 / 484861 / 485675 | 518398 / 470404 / 479701 | 0.982 | 2.55 |  |
| mg:8744f05e-4976-4430-a14e-85a167301c14 | PASS | 18372 / 18187 / 18348 | 18392 / 18210 / 18273 | 1 | 6.7 |  |
| mg:874f586e-280e-4ea1-b224-a2213ca3c25e | WEAK | 5574 / 7187 / 11224 | 2584 / 7039 / 11131 | 0.463 | 57.16 | the downloaded video shows a different amount of the animation than the preview. |
| mg:8833541d-1d2a-4281-bec2-9139e3d9c6aa | PASS | 75548 / 74065 / 71433 | 70198 / 68886 / 66864 | 0.987 | 1.97 |  |
| mg:893c85e4-940f-4cbc-b0fc-2db3a2f48392 | PASS | 518400 / 518114 / 517597 | 518400 / 517970 / 517576 | 1 | 1.75 |  |
| mg:8963b40a-b5b0-4076-8831-e1e227a9a777 | PASS | 14298 / 14312 / 13911 | 14278 / 14289 / 13900 | 1 | 4.9 |  |
| mg:8a36f4ee-a5b8-435e-bfad-bd8e91820c9e | WEAK | 518400 / 518400 / 518400 | 518400 / 517881 / 517637 | 1 | 20.19 | part of it looks different in the downloaded video (up to about 11% of the animation area differs from the preview). |
| mg:8aedc1d6-c5c8-44f0-9f3d-9ed78fd55f69 | PASS | 518400 / 518400 / 518400 | 518400 / 518400 / 518400 | 1 | 1.33 |  |
| mg:8f195239-642e-44fa-aa03-7de513e56ab4 | PASS | 193318 / 190445 / 190366 | 193942 / 191270 / 189942 | 1 | 1.14 |  |
| mg:924424d1-3f6d-4693-819c-c0cfae1aaf11 | PASS | 409052 / 491097 / 517896 | 391332 / 489830 / 517528 | 0.922 | 4.39 |  |
| mg:924f80bf-9391-405e-8307-7a9bd628e208 | PASS | 460800 / 460358 / 460088 | 460800 / 460504 / 460302 | 1 | 2.44 |  |
| mg:97d3b441-1916-48bc-a11c-9af4ff6fb0be | PASS | 516232 / 515984 / 518108 | 516148 / 515929 / 518400 | 1 | 0.91 |  |
| mg:988db173-b9f1-484e-bbed-9e33c238ff4a | WEAK | 11576 / 31191 / 33693 | 11290 / 30167 / 33171 | 1 | 21.54 | part of it looks different in the downloaded video (up to about 32% of the animation area differs from the preview). |
| mg:99e8292a-f939-469e-82c8-3ff5334ae41b | PASS | 125280 / 156600 / 84215 | 124740 / 156324 / 84330 | 1 | 0.42 |  |
| mg:9b186c75-5a70-429d-bcfb-a09805172ef9 | PASS | 517374 / 516521 / 516485 | 516569 / 516508 / 516482 | 1 | 1.14 |  |
| mg:9be0ad20-a161-485b-854f-2695a8710123 | WEAK | 20253 / 20216 / 20164 | 20253 / 20187 / 20096 | 1 | 4.98 | part of it looks different in the downloaded video (up to about 4% of the animation area differs from the preview). |
| mg:9c22e1ef-0735-46a9-9e63-c4f276aa6592 | PASS | 421317 / 444600 / 509491 | 409697 / 466664 / 511933 | 0.957 | 4.89 |  |
| mg:9c9d88f8-9123-4a5a-8236-cbeca6925318 | PASS | 518400 / 516936 / 517040 | 518400 / 516936 / 516706 | 1 | 1.74 |  |
| mg:9d11fc67-dc78-4d78-b797-f0d76c816858 | PASS | 473636 / 473525 / 473325 | 473624 / 473487 / 473372 | 1 | 0.83 |  |
| mg:9e4ffbcc-ec05-4a3b-b54f-0ffe7f571efd | PASS | 518400 / 518400 / 423157 | 518400 / 518400 / 464009 | 0.929 | 1.29 |  |
| mg:9e649199-8bda-434b-a208-862e88829668 | WEAK | 518400 / 517684 / 516110 | 518400 / 518040 / 515278 | 1 | 27.97 | part of it looks different in the downloaded video (up to about 65% of the animation area differs from the preview). |
| mg:9f4d7811-0ee5-4b92-b8cb-35e980edf8ac | PASS | 417026 / 513221 / 515875 | 414149 / 512013 / 515430 | 1 | 1.84 |  |
| mg:a2abdfc4-c794-4224-b89a-07c0f4009129 | WEAK | 518314 / 517648 / 517504 | 518400 / 517878 / 517601 | 1 | 6.8 | part of it looks different in the downloaded video (up to about 5% of the animation area differs from the preview). |
| mg:a456f6df-9683-4ff9-b4be-d80208b92d16 | PASS | 518400 / 518400 / 518400 | 518400 / 518400 / 518400 | 1 | 1.07 |  |
| mg:a6e86e59-c544-4ee5-8c49-e8bfed68712b | PASS | 518400 / 518400 / 518399 | 518400 / 518400 / 518400 | 1 | 3.65 |  |
| mg:a73aa354-9e8c-459a-a94a-78b0547d9a67 | WEAK | 518400 / 455574 / 463893 | 518400 / 420092 / 434393 | 0.956 | 9.29 | part of it looks different in the downloaded video (up to about 6% of the animation area differs from the preview). |
| mg:a75ac7ba-db04-4266-93b9-9ebd0614dc06 | FAIL |  |  |  |  | it needs a background picture that is not in the library (its default image does not exist), so it cannot be exported as is. |
| mg:a7b5e885-25ae-4970-9d5e-d451e9d8da7a | PASS | 518400 / 517150 / 517123 | 518400 / 517139 / 517123 | 1 | 0.88 |  |
| mg:a8881761-23dc-4cb7-ac6e-11aa29aa6df7 | PASS | 182384 / 182081 / 179053 | 182400 / 182145 / 178173 | 1 | 1.75 |  |
| mg:a9f9348f-eb15-4064-b5d8-f164dd82cb9b | WEAK | 518400 / 421165 / 417221 | 518400 / 461611 / 441835 | 0.912 | 9.51 | part of it looks different in the downloaded video (up to about 9% of the animation area differs from the preview). |
| mg:aa69b6e7-ef97-4baf-8594-c614d4d12117 | WEAK | 15214 / 33178 / 55689 | 15058 / 32111 / 55403 | 0.988 | 16.49 | part of it looks different in the downloaded video (up to about 17% of the animation area differs from the preview). |
| mg:ab423e37-dbc8-4e05-944a-8f0a1895332e | PASS | 7618 / 13672 / 18998 | 7612 / 13660 / 18981 | 1 | 1.41 |  |
| mg:afe39099-fba4-4b59-ad48-31a2bf55bc61 | PASS | 9059 / 10384 / 9816 | 8580 / 9722 / 9698 | 1 | 17.44 |  |
| mg:b0e7ccf7-d84c-4baf-aca4-678d3ad4b11e | PASS | 211429 / 210541 / 210465 | 211450 / 210545 / 210457 | 1 | 1.25 |  |
| mg:b18138db-db81-4e97-8eec-30e69ca071b3 | PASS | 518400 / 518173 / 515925 | 518400 / 518377 / 515780 | 1 | 1.17 |  |
| mg:b30d07d4-30ba-4db6-8970-093b1cfcecf7 | WEAK | 5053 / 15269 / 24024 | 5349 / 16584 / 26218 | 1 | 51.01 | part of it looks different in the downloaded video (up to about 46% of the animation area differs from the preview). |
| mg:b5cb1e75-4e94-4f37-b5c6-4c309320b2bd | PASS | 518400 / 518252 / 516390 | 518400 / 518268 / 518070 | 1 | 6.18 |  |
| mg:b6ed6fcb-f11c-4209-8f45-9217ccb9d03c | PASS | 27687 / 26824 / 27468 | 27748 / 26749 / 27501 | 1 | 3.53 |  |
| mg:b820ad1e-f2e5-4a49-93de-28add26db506 | PASS | 16144 / 16135 / 16090 | 16102 / 16071 / 16070 | 1 | 3.38 |  |
| mg:b90365b4-68f6-4de6-9d79-96f6bb9f90e4 | PASS | 518215 / 514195 / 513544 | 518354 / 514014 / 513192 | 1 | 2.43 |  |
| mg:bbab918f-c597-4b24-a39e-db2641ae84d3 | PASS | 518325 / 517908 / 517827 | 518400 / 518073 / 517937 | 1 | 0.34 |  |
| mg:bf565cad-9797-470c-909a-e91e5f5ba0a8 | PASS | 36317 / 36103 / 36004 | 36014 / 36059 / 35989 | 1 | 3.42 |  |
| mg:c1d4287a-a6b4-4710-a1dd-bc6420554923 | PASS | 518400 / 518267 / 517608 | 518400 / 518245 / 518079 | 1 | 3.93 |  |
| mg:c206d9e8-7cc6-428f-a030-65f5758641a5 | PASS | 171528 / 315578 / 473787 | 160525 / 293532 / 453207 | 0.97 | 1.48 |  |
| mg:c430c730-8ff2-4a4b-86af-230563431c49 | PASS | 518400 / 517033 / 517011 | 518400 / 516990 / 516960 | 1 | 0.82 |  |
| mg:c480c5c8-9812-49ab-a04b-1dfef0405aa8 | PASS | 168148 / 167929 / 166068 | 168174 / 165898 / 164945 | 1 | 2.63 |  |
| mg:c63df7ef-fc63-491b-ae4b-30a34d88d8ae | PASS | 518400 / 516570 / 516532 | 518400 / 516569 / 516529 | 1 | 0.81 |  |
| mg:c6508fa2-0507-45af-b0a4-9859f49fec0d | WEAK | 518273 / 437428 / 435473 | 518400 / 435914 / 432831 | 0.987 | 6.08 | part of it looks different in the downloaded video (up to about 4% of the animation area differs from the preview). |
| mg:c70deeb4-4dbd-4b99-b755-ef391932da88 | PASS | 518400 / 517900 / 517841 | 518400 / 518035 / 517814 | 1 | 2.01 |  |
| mg:c77f1306-07a0-400c-aa05-303538c87ea0 | PASS | 518400 / 518367 / 518015 | 518400 / 518367 / 518305 | 1 | 1.77 |  |
| mg:c8675840-2115-4060-be44-0d6be2fc8827 | FAIL |  |  |  |  | the video renderer cannot read this animation back (a canvas it draws is blocked as unsafe). |
| mg:c987c3d3-e85b-40cf-adca-44ca22b6215a | PASS | 19182 / 20187 / 20844 | 19156 / 20295 / 20828 | 1 | 6.28 |  |
| mg:ca1b1b60-d036-4dfb-a02c-1b511a45a27f | PASS | 518400 / 518264 / 517216 | 518400 / 518244 / 517252 | 1 | 1.33 |  |
| mg:ca391141-ac35-4672-a2ab-90980ddae765 | PASS | 518400 / 518400 / 518400 | 518400 / 518400 / 518400 | 1 | 1.13 |  |
| mg:cc793049-2b5e-4e06-b952-9834524bb169 | PASS | 13309 / 17305 / 17535 | 12964 / 16746 / 17022 | 1 | 5.49 |  |
| mg:ccbf5be2-d5a7-45f5-835a-016ad845cc33 | WEAK | 191542 / 190506 / 190532 | 191513 / 190937 / 190114 | 1 | 96.24 | part of it looks different in the downloaded video (up to about 47% of the animation area differs from the preview). |
| mg:ce7beafd-29bf-45cd-aa55-4e51346bfef6 | PASS | 367825 / 447273 / 516655 | 402300 / 486861 / 517999 | 0.916 | 5.34 |  |
| mg:d03ead86-a81b-4638-98d3-2fae21c1715b | PASS | 518400 / 21866 / 492388 | 518400 / 18822 / 497910 | 0.989 | 10.3 |  |
| mg:d2154a1c-35fa-4685-bbe6-e577adab14bb | PASS | 444186 / 465166 / 492855 | 391784 / 429329 / 483540 | 0.766 | 9.84 |  |
| mg:d466a3cb-a87f-4bf1-9da2-a074d9c4ef6f | PASS | 17251 / 17283 / 14083 | 17247 / 17300 / 14143 | 1 | 5.03 |  |
| mg:d490ac7f-2e06-469d-ab59-0584094ac5da | PASS | 18285 / 40821 / 40794 | 18079 / 40390 / 40390 | 1 | 6.52 |  |
| mg:d82c1bd4-4654-4f92-809d-32eba00a88f0 | PASS | 518400 / 518292 / 518232 | 518400 / 518244 / 518183 | 1 | 0.22 |  |
| mg:d8ed2e4b-8b7e-4b4d-8942-7ac0c4b7800a | WEAK | 518400 / 518400 / 518230 | 518400 / 518400 / 518071 | 1 | 5.34 | part of it looks different in the downloaded video (up to about 5% of the animation area differs from the preview). |
| mg:d9970c80-3703-4aa6-a4b1-882d7ce0e906 | PASS | 518400 / 518248 / 518186 | 518400 / 518295 / 518247 | 1 | 0.19 |  |
| mg:dbbdb754-7b3f-49c9-afd6-c4fea2afeec3 | PASS | 18000 / 18000 / 18251 | 18000 / 18000 / 18268 | 1 | 6.31 |  |
| mg:dcdf9f3a-2878-4788-af40-69007b040f8c | PASS | 518400 / 518360 / 518138 | 518400 / 518327 / 518139 | 1 | 0.97 |  |
| mg:dd96bb2f-ec3c-466b-84b6-23c5735339b7 | PASS | 518207 / 517868 / 515981 | 518268 / 517378 / 516026 | 1 | 1.52 |  |
| mg:dde936b2-bdc0-411d-800e-9fbfc34e3827 | PASS | 13637 / 22732 / 32731 | 11967 / 20164 / 27719 | 1 | 7.09 |  |
| mg:dfda4ffe-ab11-4da3-94e7-963a41d79fb4 | PASS | 507929 / 518275 / 482834 | 507960 / 518250 / 482825 | 1 | 2.06 |  |
| mg:e0d468df-601e-4ac6-befe-9870696b4f2c | PASS | 233820 / 233030 / 232845 | 233820 / 233098 / 232874 | 1 | 1.61 |  |
| mg:e7d1fceb-4526-42bc-b8a7-fec4407e5a51 | WEAK | 105519 / 191296 / 192375 | 105448 / 191072 / 192375 | 1 | 13.12 | part of it looks different in the downloaded video (up to about 19% of the animation area differs from the preview). |
| mg:e816057d-bd49-4a82-880c-d4555a9c1dce | PASS | 331538 / 331532 / 319092 | 331534 / 331530 / 319102 | 1 | 0.72 |  |
| mg:ea1d0a33-02a9-4d9e-ae44-99a4e133561c | PASS | 487117 / 504049 / 516535 | 487125 / 501005 / 517178 | 0.995 | 3.56 |  |
| mg:ec40c650-4d7d-476f-a891-fe4d722fdcca | PASS | 157078 / 167047 / 131050 | 157101 / 167053 / 130547 | 1 | 1.08 |  |
| mg:ec5bfc1f-7826-40ad-9657-46b33ab730e6 | PASS | 162579 / 173797 / 182346 | 163589 / 175241 / 182672 | 1 | 2.21 |  |
| mg:ec6ac23d-85e8-4b16-9135-7665f5a03aa8 | PASS | 518400 / 518400 / 518314 | 518400 / 518400 / 518239 | 1 | 2.45 |  |
| mg:ef4231df-8e0a-43b8-9dfc-76bac9c1eeb9 | PASS | 236480 / 236127 / 235784 | 239580 / 239670 / 239457 | 1 | 5.16 |  |
| mg:f00fd95b-31ae-4fda-ae41-cb1bbcb4df02 | PASS | 518383 / 518370 / 518347 | 518400 / 518348 / 518318 | 1 | 7.78 |  |
| mg:f3fb5e13-4727-45d2-8c1d-fb963b354a1e | PASS | 518400 / 518245 / 514951 | 518400 / 518270 / 518106 | 1 | 3.57 |  |
| mg:f4ed16bb-209c-4f61-89ea-4eb6a6909163 | PASS | 183616 / 184008 / 184006 | 183542 / 183924 / 183922 | 1 | 1.48 |  |
| mg:f52a0891-8de8-4fdd-a383-3e62a8793a0f | PASS | 518400 / 518400 / 518400 | 518400 / 518400 / 518400 | 1 | 1.38 |  |
| mg:f59761bb-89af-47ae-a79a-bbe0bf1a365c | PASS | 232029 / 230938 / 230718 | 232858 / 231026 / 230910 | 1 | 2.24 |  |
| mg:f7361a72-e5c6-4ed7-aebf-95fd541676d5 | PASS | 518400 / 515905 / 515650 | 518400 / 515725 / 515677 | 1 | 0.76 |  |
| mg:f767f837-0255-49c4-8f17-01a168f1f7a3 | PASS | 518400 / 517803 / 512784 | 518400 / 517701 / 512761 | 1 | 1.4 |  |
| mg:f9b5adcd-fc88-4f3b-b4f2-c74befe1317e | PASS | 61024 / 516703 / 517492 | 59385 / 516129 / 517655 | 1 | 3.24 |  |
| mg:fb80f5e4-170e-4cd0-a9da-e59829d9e8d5 | PASS | 429553 / 429523 / 429422 | 433696 / 432809 / 433700 | 1 | 1.33 |  |
| mg:fc1c2614-8907-4dd4-b0ea-0ef7f272a3e0 | PASS | 506520 / 516918 / 516692 | 506520 / 516563 / 513646 | 1 | 1.68 |  |
| mg:kb-beige-grid | PASS | 499007 / 498959 / 495980 | 498676 / 498437 / 495141 | 1 | 4.14 |  |
| mg:kb-chalkboard | PASS | 475495 / 21637 / 21758 | 498527 / 20909 / 20539 | 0.972 | 15.78 |  |
| mg:kb-collage-split | PASS | 322231 / 322214 / 321717 | 322466 / 322402 / 321885 | 1 | 1.72 |  |
| mg:kb-cream-window | WEAK | 316002 / 315434 / 315163 | 116453 / 116406 / 116209 | 0.324 | 139.19 | the downloaded video shows a different amount of the animation than the preview. |
| mg:kb-kraft-corner | PASS | 518400 / 518400 / 518388 | 518400 / 518400 / 518400 | 1 | 4.19 |  |
| mg:kb-latte-lines | PASS | 500259 / 500247 / 499910 | 499908 / 499787 / 499375 | 1 | 1.53 |  |
| mg:kb-parchment | PASS | 497704 / 497690 / 497680 | 497236 / 497235 / 497228 | 1 | 4.16 |  |
| mg:kb-split-dots | PASS | 464457 / 464412 / 463887 | 464438 / 464385 / 463864 | 1 | 1.55 |  |
| mg:kb-split-note | PASS | 464933 / 464865 / 464586 | 464868 / 464824 / 464555 | 1 | 1.24 |  |
| mg:ss-before-after | PASS | 61081 / 60955 / 60924 | 61072 / 61012 / 61053 | 1 | 2.25 |  |
| mg:ss-big-caption | PASS | 55410 / 58020 / 59857 | 56246 / 57964 / 58945 | 1 | 3.23 |  |
| mg:ss-big-number | PASS | 8008 / 7800 / 7078 | 7448 / 7558 / 6994 | 1 | 14.72 |  |
| mg:ss-chapter | PASS | 79699 / 81769 / 84773 | 81954 / 82639 / 85314 | 1 | 1.62 |  |
| mg:ss-checklist | PASS | 5886 / 7037 / 7029 | 5700 / 6675 / 6675 | 1 | 21.16 |  |
| mg:ss-cover-title | PASS | 5753 / 6253 / 6709 | 5657 / 5684 / 6103 | 1 | 9.06 |  |
| mg:ss-cta-follow | PASS | 9771 / 10807 / 9993 | 9780 / 10788 / 9973 | 1 | 7.6 |  |
| mg:ss-episode-badge | PASS | 5578 / 5712 / 5913 | 5584 / 5719 / 5917 | 1 | 2.75 |  |
| mg:ss-keyword-pop | PASS | 13948 / 13200 / 11735 | 13855 / 12910 / 11503 | 1 | 11.08 |  |
| mg:ss-name-bar | PASS | 16468 / 17378 / 17854 | 16540 / 17191 / 17671 | 1 | 4 |  |
| mg:ss-note-sticker | PASS | 21438 / 21956 / 22229 | 21457 / 22031 / 22233 | 1 | 3.77 |  |
| mg:ss-price-tag | PASS | 12890 / 13270 / 13674 | 12946 / 13295 / 13589 | 1 | 3.83 |  |
| mg:ss-quote-card | PASS | 102605 / 104206 / 107675 | 104156 / 106236 / 108338 | 1 | 2.81 |  |
| mg:ss-social-actions | PASS | 1878 / 3772 / 3741 | 1591 / 3625 / 3685 | 1 | 17.16 |  |
| mg:ss-step-list | PASS (measured WEAK) | 7773 / 73654 / 75048 | 50873 / 73569 / 73639 | 0.284 | 3.79 |  |
| micro-transitions | PASS | 518400 / 518370 / 518347 | 518400 / 518308 / 518271 | 1 | 1.23 |  |
| mk-background | PASS | 518400 / 518400 / 518400 | 518400 / 518400 / 518400 | 1 | 14.13 |  |
| mk-callout-highlight | PASS | 6578 / 6267 / 5664 | 6435 / 6178 / 5486 | 0.994 | 7.1 |  |
| mk-placeholder-grid | WEAK | 334625 / 336985 / 336940 | 335938 / 337353 / 337349 | 1 | 10.12 | part of it looks different in the downloaded video (up to about 19% of the animation area differs from the preview). |
| mk-progress-stat | PASS | 4844 / 4941 / 5585 | 5141 / 5158 / 5523 | 0.699 | 15.15 |  |
| multiplayer-cursors | PASS | 518306 / 518132 / 518166 | 501953 / 516511 / 518400 | 0.973 | 3.68 |  |
| news-ticker | PASS | 86840 / 80310 / 86438 | 83886 / 76609 / 79644 | 0.966 | 4.77 |  |
| notes-typing | PASS | 518400 / 517997 / 517751 | 518400 / 518130 / 517964 | 1 | 0.83 |  |
| notification-cascade | PASS | 163705 / 161835 / 162029 | 163653 / 161792 / 161883 | 1 | 1.81 |  |
| number-pop-in | PASS | 518400 / 518335 / 518328 | 518400 / 518361 / 518319 | 1 | 1.19 |  |
| nyt-graph | WEAK | 518400 / 516519 / 516285 | 518400 / 518400 / 518400 | 1 | 5.56 | part of it looks different in the downloaded video (up to about 3% of the animation area differs from the preview). |
| oscilloscope-trace | PASS | 516661 / 514542 / 515374 | 515366 / 514188 / 515968 | 1 | 1.15 |  |
| oversized-cursor | WEAK | 3501 / 4123 / 4159 | 1662 / 1638 / 1632 | 0.41 | 161.93 | the downloaded video shows a different amount of the animation than the preview. |
| page-slide | PASS | 44627 / 44645 / 44639 | 44619 / 44619 / 44623 | 1 | 2.8 |  |
| panel-reveal | PASS | 518400 / 518323 / 518301 | 518400 / 518329 / 518313 | 1 | 1.13 |  |
| per-word-crossfade | PASS | 518400 / 518199 / 518127 | 518400 / 518213 / 518136 | 1 | 0.97 |  |
| perspective-marquee | WEAK | 518400 / 517092 / 516774 | 518400 / 517411 / 517224 | 1 | 9.03 | part of it looks different in the downloaded video (up to about 5% of the animation area differs from the preview). |
| product-promo | PASS | 518391 / 518400 / 518400 | 518378 / 518218 / 518400 | 1 | 1.35 |  |
| push-in | PASS | 481279 / 216540 / 285531 | 480107 / 289833 / 350381 | 0.753 | 9 |  |
| rack-focus | PASS | 514356 / 507197 / 508020 | 513372 / 507207 / 510943 | 1 | 2.35 |  |
| reddit-post | PASS | 99700 / 99416 / 102345 | 100331 / 100393 / 102679 | 1 | 2.22 |  |
| rgb-glitch-text | WEAK | 2372 / 2367 / 2363 | 2152 / 2106 / 2108 | 1 | 71.2 | part of it looks different in the downloaded video (up to about 88% of the animation area differs from the preview). |
| ridged-burn | PASS | 518400 / 517963 / 517790 | 518400 / 517992 / 517838 | 1 | 2.85 |  |
| ripple-waves | PASS | 518400 / 518004 / 517739 | 518400 / 518400 / 516960 | 1 | 1.7 |  |
| rui:ai-generation-canvas | PASS | 445773 / 517866 / 516056 | 452828 / 518111 / 516540 | 0.989 | 3.01 |  |
| rui:animated-bar-chart | PASS | 518330 / 517929 / 517782 | 518310 / 518005 / 517928 | 1 | 1.21 |  |
| rui:animated-noise-grain | WEAK | 2442 / 2450 / 2467 | 333170 / 300461 / 219065 | 0.008 | 16.97 | the downloaded video shows a different amount of the animation than the preview. |
| rui:arrow-annotate | PASS | 186 / 434 / 505 | 179 / 387 / 465 | 1 | 14.9 |  |
| rui:audio-scrubber | PASS | 6968 / 7084 / 7201 | 6380 / 6410 / 6382 | 1 | 11.04 |  |
| rui:aurora-bg | WEAK | 518400 / 518397 / 518333 | 518400 / 518400 / 518400 | 1 | 8.91 | part of it looks different in the downloaded video (up to about 5% of the animation area differs from the preview). |
| rui:auto-fit-title | PASS | 518378 / 517757 / 517580 | 518394 / 518050 / 517724 | 1 | 3.78 |  |
| rui:badge-stamp | PASS | 2735 / 2686 / 2602 | 2974 / 2476 / 2468 | 0.837 | 12.34 |  |
| rui:bar-chart-race | PASS | 20303 / 13752 / 22196 | 20255 / 14060 / 22110 | 1 | 2.36 |  |
| rui:bento-pan | PASS | 517339 / 515770 / 513811 | 515793 / 516437 / 515902 | 1 | 2.88 |  |
| rui:blob-morph | PASS | 11895 / 11872 / 11868 | 11807 / 11791 / 11817 | 1 | 0.91 |  |
| rui:blur-focus-in | PASS | 9759 / 9733 / 9734 | 9664 / 9673 / 9655 | 1 | 12.43 |  |
| rui:blur-in | PASS | 17507 / 17477 / 17473 | 17526 / 17526 / 17497 | 1 | 3.17 |  |
| rui:blur-reveal | PASS | 518400 / 518400 / 518400 | 518400 / 518400 / 518400 | 1 | 1.39 |  |
| rui:browser-flow | PASS | 518380 / 517928 / 516078 | 518400 / 517981 / 516213 | 1 | 4.26 |  |
| rui:bubble-chart-pack | PASS | 22255 / 30261 / 30207 | 22135 / 30062 / 30111 | 1 | 6 |  |
| rui:calendar-month-fill | PASS | 518315 / 516090 / 517244 | 518276 / 516194 / 517249 | 1 | 1.41 |  |
| rui:callout-spotlight | PASS | 518400 / 518306 / 518274 | 518400 / 518314 / 518298 | 1 | 1.42 |  |
| rui:candlestick-chart | PASS | 22154 / 22162 / 22351 | 22249 / 22248 / 22239 | 0.999 | 2.96 |  |
| rui:caption-bumper | PASS | 518398 / 518121 / 518132 | 518400 / 518286 / 518058 | 1 | 5.71 |  |
| rui:caption-emoji-beat | PASS | 8279 / 8162 / 7095 | 8260 / 8145 / 7099 | 1 | 19 |  |
| rui:caption-highlight | PASS | 9588 / 9742 / 9774 | 8817 / 9307 / 9115 | 1 | 8.38 |  |
| rui:caption-scene | PASS | 86836 / 105034 / 116084 | 88608 / 105464 / 117957 | 1 | 3.4 |  |
| rui:changelog-entry | PASS | 518286 / 516992 / 516660 | 518372 / 517106 / 516837 | 1 | 1.72 |  |
| rui:chat-gpt | PASS | 518400 / 518141 / 517952 | 518400 / 518169 / 518052 | 1 | 1.09 |  |
| rui:chat-to-preview | PASS | 518384 / 518103 / 516618 | 518397 / 518187 / 516662 | 1 | 1.33 |  |
| rui:chromatic-aberration-wipe | WEAK | 518400 / 518400 / 518400 | 518400 / 518400 / 518400 | 1 | 57.48 | part of it looks different in the downloaded video (up to about 99% of the animation area differs from the preview). |
| rui:claude-chat | PASS | 518400 / 518336 / 518213 | 518400 / 518325 / 518232 | 1 | 1.13 |  |
| rui:claude-code | PASS | 518400 / 493677 / 491684 | 518400 / 493560 / 488730 | 1 | 1.92 |  |
| rui:code-accordion | PASS | 518346 / 517431 / 517439 | 518326 / 517514 / 517664 | 1 | 3.03 |  |
| rui:code-diff-wipe | PASS | 518376 / 517967 / 517532 | 518384 / 517977 / 516222 | 1 | 3.57 |  |
| rui:code-reveal | PASS | 518376 / 517931 / 517722 | 518350 / 517260 / 516956 | 1 | 1.97 |  |
| rui:comment-callout | PASS | 518359 / 517861 / 517014 | 518359 / 517977 / 517681 | 1 | 2.73 |  |
| rui:commit-graph | PASS | 518381 / 517870 / 517621 | 518359 / 517887 / 517568 | 1 | 1.38 |  |
| rui:comparison-bars | PASS | 7963 / 13848 / 13846 | 8243 / 14126 / 14115 | 1 | 4.55 |  |
| rui:comparison-table | PASS | 518387 / 517948 / 517752 | 518400 / 517923 / 517860 | 1 | 1.35 |  |
| rui:confetti-burst | WEAK | 55 / 0 / 0 | 1222 / 0 / 0 | 0 | 74.82 | the downloaded video shows a different amount of the animation than the preview. |
| rui:connector-lines | PASS | 259 / 342 / 333 | 209 / 291 / 287 | 1 | 24.05 |  |
| rui:countdown-timer | PASS | 518392 / 518281 / 518234 | 518398 / 518277 / 518267 | 1 | 1.24 |  |
| rui:counter | WEAK | 9759 / 8444 / 10296 | 10347 / 9115 / 10435 | 0.93 | 54.84 | part of it looks different in the downloaded video (up to about 51% of the animation area differs from the preview). |
| rui:cursor-path | FAIL | 7 / 18 / 25 | 339 / 416 / 542 |  |  | it is missing from the downloaded video. |
| rui:dashboard-populate | PASS | 518400 / 517758 / 517598 | 518400 / 518017 / 517747 | 1 | 3.07 |  |
| rui:dashed-path-travel | PASS | 282 / 324 / 350 | 284 / 321 / 343 | 1 | 9.82 |  |
| rui:data-flow-pipes | PASS | 518165 / 517062 / 516504 | 518036 / 517375 / 518164 | 1 | 2.17 |  |
| rui:data-story | PASS | 518360 / 517421 / 518399 | 518400 / 517846 / 518400 | 1 | 3.3 |  |
| rui:depth-of-field-blur | PASS | 518399 / 517231 / 516288 | 518400 / 517076 / 515947 | 1 | 1.43 |  |
| rui:directional-wipe | PASS | 518400 / 518400 / 518400 | 518400 / 518400 / 518400 | 1 | 1.38 |  |
| rui:donut-chart | WEAK | 13571 / 14221 / 14217 | 13395 / 14043 / 14005 | 1 | 15.05 | part of it looks different in the downloaded video (up to about 7% of the animation area differs from the preview). |
| rui:drag-drop-flow | PASS | 518336 / 517271 / 516611 | 518380 / 517375 / 517207 | 1 | 3.7 |  |
| rui:dynamic-grid | PASS | 518400 / 518400 / 517411 | 518400 / 518400 / 518400 | 0.999 | 1.56 |  |
| rui:ecosystem-orbit | WEAK | 38241 / 43227 / 38827 | 512600 / 512616 / 516997 | 0.088 | 42.03 | the downloaded video shows a different amount of the animation than the preview. |
| rui:end-card | PASS | 518396 / 518136 / 517965 | 518400 / 518249 / 518070 | 1 | 3.9 |  |
| rui:fade-in | PASS | 4538 / 4495 / 4495 | 4444 / 4450 / 4435 | 1 | 13.65 |  |
| rui:fade-out | PASS | 3815 / 3806 / 3805 | 3802 / 3802 / 3780 | 1 | 17.39 |  |
| rui:faq-accordion | PASS | 518370 / 517638 / 517660 | 518394 / 517746 / 517603 | 1 | 1.27 |  |
| rui:feature-list | PASS | 518394 / 517966 / 517719 | 518400 / 518136 / 517883 | 1 | 3.73 |  |
| rui:file-tree-reveal | PASS | 518340 / 518106 / 517923 | 518361 / 518161 / 518023 | 1 | 1.17 |  |
| rui:follow-through | PASS | 1334 / 391 / 211 | 1378 / 407 / 217 | 1 | 9.4 |  |
| rui:form-fill-sequence | PASS | 518365 / 516197 / 515153 | 518387 / 516294 / 515207 | 1 | 1.46 |  |
| rui:frosted-glass-wipe | WEAK | 518400 / 518400 / 518400 | 518400 / 518400 / 518400 | 1 | 10.73 | part of it looks different in the downloaded video (up to about 8% of the animation area differs from the preview). |
| rui:funnel-chart | WEAK | 16169 / 17491 / 17468 | 16216 / 17602 / 17587 | 0.998 | 9.63 | part of it looks different in the downloaded video (up to about 3% of the animation area differs from the preview). |
| rui:gantt-timeline | PASS | 2975 / 2983 / 2989 | 3032 / 3051 / 3045 | 1 | 14.21 |  |
| rui:gauge-dial | WEAK | 6557 / 6700 / 6674 | 6460 / 6583 / 6572 | 0.999 | 10.22 | part of it looks different in the downloaded video (up to about 4% of the animation area differs from the preview). |
| rui:globe-arc | PASS | 19827 / 17268 / 19104 | 19348 / 16987 / 19143 | 1 | 1.41 |  |
| rui:glow-pulse | PASS | 6313 / 9294 / 6102 | 6318 / 9479 / 6092 | 1 | 4.55 |  |
| rui:handwriting-text | PASS | 2685 / 5448 / 7217 | 2625 / 5365 / 7055 | 1 | 9.85 |  |
| rui:heatmap-grid | PASS | 13005 / 27628 / 39229 | 13137 / 28168 / 39243 | 0.989 | 3.74 |  |
| rui:hero-device-assemble | PASS | 518382 / 517804 / 503796 | 518400 / 518087 / 514419 | 0.997 | 4.94 |  |
| rui:hook-card | PASS | 518396 / 517578 / 517155 | 518400 / 517828 / 517673 | 1 | 5.8 |  |
| rui:ik-rig | PASS | 6615 / 6376 / 6452 | 6562 / 6377 / 6428 | 1 | 2.53 |  |
| rui:image-expand | WEAK | 354656 / 75053 / 102078 | 391227 / 108565 / 50790 | 0.533 | 1.36 | the downloaded video shows a different amount of the animation than the preview. |
| rui:infinite-marquee | PASS | 14830 / 14819 / 14923 | 14914 / 14898 / 14988 | 1 | 5.51 |  |
| rui:intro | PASS | 518393 / 518027 / 517746 | 518400 / 518247 / 517466 | 1 | 8.28 |  |
| rui:kanban-move | PASS | 518333 / 517675 / 517589 | 518389 / 517781 / 517627 | 1 | 1.31 |  |
| rui:karaoke-captions | PASS | 10998 / 12236 / 12555 | 11066 / 11688 / 12174 | 1 | 5.32 |  |
| rui:light-rays | PASS | 518400 / 518355 / 504716 | 518400 / 518400 / 502934 | 0.999 | 1.65 |  |
| rui:light-sweep-text | PASS | 9454 / 9276 / 9241 | 9336 / 9211 / 9178 | 1 | 5.53 |  |
| rui:light-tunnel-bg | PASS | 518400 / 518400 / 518400 | 518400 / 518400 / 518400 | 1 | 0.96 |  |
| rui:line-chart-draw | PASS | 46376 / 48553 / 45978 | 45443 / 50093 / 48289 | 1 | 4.1 |  |
| rui:liquid-text-morph | WEAK | 8370 / 8722 / 8997 | 5008 / 8109 / 8179 | 0.746 | 46.16 | part of it looks different in the downloaded video (up to about 59% of the animation area differs from the preview). |
| rui:live-code-split | PASS | 518382 / 517782 / 517186 | 518386 / 517891 / 517524 | 1 | 2.49 |  |
| rui:logo-reveal | PASS | 518400 / 518277 / 517663 | 518400 / 518219 / 518042 | 1 | 2.35 |  |
| rui:logo-wall | PASS | 518390 / 517462 / 517839 | 518400 / 517520 / 517344 | 1 | 1.39 |  |
| rui:lower-third | PASS | 21048 / 20849 / 21060 | 21015 / 20785 / 20819 | 1 | 3.9 |  |
| rui:marker-highlight | PASS | 76592 / 88485 / 87516 | 76392 / 87384 / 87339 | 1 | 3.85 |  |
| rui:masked-slide-reveal | PASS | 33621 / 33550 / 33544 | 33459 / 33459 / 33384 | 1 | 8.34 |  |
| rui:matrix-decode | PASS | 6144 / 7170 / 7251 | 6020 / 6836 / 6836 | 1 | 5.23 |  |
| rui:mesh-gradient-bg | PASS | 518400 / 518400 / 518400 | 518400 / 518400 / 518400 | 1 | 0.77 |  |
| rui:metric-ticker | PASS | 517421 / 515380 / 517064 | 517423 / 515449 / 516977 | 1 | 3.14 |  |
| rui:motion-trail | PASS | 6564 / 6566 / 6580 | 6520 / 6511 / 6623 | 1 | 15.47 |  |
| rui:multi-device-lineup | WEAK | 32657 / 35408 / 36292 | 32201 / 35318 / 36084 | 1 | 6.86 | part of it looks different in the downloaded video (up to about 3% of the animation area differs from the preview). |
| rui:neon-flicker-text | PASS | 33239 / 32163 / 32538 | 32979 / 31947 / 32250 | 1 | 2.82 |  |
| rui:news-ticker-bar | PASS | 76468 / 78839 / 81539 | 76428 / 78888 / 80731 | 1 | 3.42 |  |
| rui:notification-stack | PASS | 29812 / 54089 / 55156 | 29572 / 53344 / 54850 | 1 | 2.34 |  |
| rui:opencode | PASS | 518384 / 518072 / 517711 | 518381 / 517829 / 517337 | 1 | 0.49 |  |
| rui:orbit-motion | WEAK | 3668 / 3637 / 3667 | 3473 / 3494 / 3419 | 1 | 25.76 | part of it looks different in the downloaded video (up to about 13% of the animation area differs from the preview). |
| rui:org-chart-build | PASS | 518236 / 516726 / 516642 | 518399 / 516970 / 517247 | 1 | 1.36 |  |
| rui:parallax-layers | PASS | 518400 / 517832 / 517686 | 518400 / 517617 / 517356 | 1 | 1.22 |  |
| rui:path-draw | PASS | 1046 / 1128 / 1087 | 1185 / 1275 / 1252 | 1 | 10.67 |  |
| rui:perspective-marquee | WEAK | 518400 / 517498 / 517473 | 518400 / 517576 / 517392 | 1 | 5.32 | part of it looks different in the downloaded video (up to about 4% of the animation area differs from the preview). |
| rui:pie-slice-reveal | PASS | 18650 / 24988 / 25108 | 18523 / 24798 / 24960 | 1 | 2.7 |  |
| rui:poll-overlay | PASS | 198389 / 197958 / 197218 | 198389 / 198570 / 196648 | 1 | 2.19 |  |
| rui:pricing-card | PASS | 518390 / 517793 / 517534 | 518400 / 517935 / 517617 | 1 | 2.28 |  |
| rui:progress-bar | PASS | 11488 / 11444 / 11438 | 11174 / 10979 / 10960 | 1 | 3.86 |  |
| rui:quiz-question | PASS | 518333 / 517383 / 516595 | 518365 / 517513 / 516359 | 1 | 1.2 |  |
| rui:quote-card | PASS | 518392 / 518083 / 517837 | 518400 / 518190 / 517999 | 1 | 4.08 |  |
| rui:radar-chart | PASS | 2635 / 21832 / 22827 | 2699 / 21852 / 22806 | 0.997 | 22.56 |  |
| rui:reaction-burst | PASS | 7168 / 13162 / 17765 | 7018 / 12859 / 16840 | 0.979 | 8.13 |  |
| rui:rgb-glitch-text | PASS | 40142 / 39099 / 38672 | 40206 / 39665 / 38553 | 1 | 4.52 |  |
| rui:roadmap-lanes | PASS | 518378 / 517768 / 508386 | 518399 / 517948 / 506961 | 0.999 | 1.37 |  |
| rui:rotate-in | PASS | 6377 / 6316 / 6316 | 6371 / 6309 / 6293 | 1 | 17.9 |  |
| rui:scanline-crt | PASS | 98659 / 88423 / 82345 | 145160 / 124019 / 84956 | 0.699 | 12.34 |  |
| rui:scatter-plot-pop | PASS | 3920 / 3895 / 3895 | 4074 / 4076 / 4034 | 0.993 | 13.99 |  |
| rui:scramble-text | PASS | 14790 / 17659 / 17647 | 14836 / 17722 / 17714 | 1 | 3.58 |  |
| rui:search-results-populate | PASS | 518395 / 517629 / 517190 | 518400 / 517508 / 517303 | 1 | 1.4 |  |
| rui:shape-layer | PASS | 2131 / 2549 / 2168 | 1919 / 2178 / 1925 | 1 | 13.64 |  |
| rui:shape-morph | PASS | 17011 / 12816 / 9657 | 16931 / 12733 / 9573 | 1 | 0.81 |  |
| rui:showcase | PASS | 518329 / 517562 / 517883 | 518400 / 517813 / 518033 | 1 | 3.9 |  |
| rui:simulated-cursor | PASS | 325 / 919 / 924 | 303 / 879 / 879 | 1 | 11.96 |  |
| rui:skew-in | PASS | 33258 / 33304 / 33277 | 33092 / 33320 / 33253 | 1 | 1.81 |  |
| rui:slide-left | PASS | 7690 / 7690 / 7684 | 7686 / 7689 / 7680 | 1 | 16.61 |  |
| rui:slide-up | PASS | 6684 / 6682 / 6678 | 6685 / 6685 / 6683 | 1 | 2.87 |  |
| rui:slit-scan | WEAK | 4328 / 4431 / 4516 | 4271 / 4277 / 4314 | 1 | 27.02 | part of it looks different in the downloaded video (up to about 3% of the animation area differs from the preview). |
| rui:slot-roll | PASS | 6315 / 6831 / 6827 | 6302 / 6822 / 6815 | 1 | 4.16 |  |
| rui:sparkline-row | WEAK | 2796 / 3003 / 2989 | 2734 / 2946 / 2946 | 1 | 18.34 | part of it looks different in the downloaded video (up to about 4% of the animation area differs from the preview). |
| rui:spatial-push | PASS | 518400 / 518400 / 518400 | 518400 / 518400 / 518400 | 1 | 1.38 |  |
| rui:speaker-label-captions | PASS | 8283 / 8229 / 21591 | 8221 / 8175 / 23962 | 0.997 | 7.54 |  |
| rui:split-screen | WEAK | 517964 / 518305 / 518114 | 516181 / 518388 / 518400 | 1 | 18.57 | part of it looks different in the downloaded video (up to about 29% of the animation area differs from the preview). |
| rui:split-text-chars | PASS | 12763 / 12762 / 12738 | 12619 / 12657 / 12596 | 1 | 4.74 |  |
| rui:sports-scorebug | PASS | 18503 / 18071 / 18279 | 18474 / 17992 / 18159 | 1 | 4.52 |  |
| rui:spring-in | PASS | 6889 / 6904 / 6898 | 6759 / 6887 / 6868 | 1 | 16.95 |  |
| rui:squash-stretch | PASS | 1092 / 1106 / 925 | 1057 / 1054 / 880 | 1 | 23.4 |  |
| rui:stacked-area-chart | PASS | 5996 / 30304 / 39799 | 6042 / 30375 / 39437 | 1 | 8.29 |  |
| rui:staggered-fade-up | PASS | 13720 / 13678 / 13660 | 13616 / 13624 / 13585 | 1 | 6.3 |  |
| rui:stat-card | PASS | 517310 / 517889 / 515466 | 501250 / 516848 / 516060 | 0.993 | 3.18 |  |
| rui:stroke-to-fill-text | PASS | 11734 / 13963 / 16069 | 10370 / 12984 / 15780 | 1 | 12.55 |  |
| rui:subtitle-translate | PASS | 26465 / 0 / 0 | 26460 / 0 / 0 | 1 | 4.1 |  |
| rui:tab-switch-panel | PASS | 518377 / 517971 / 506148 | 518366 / 518040 / 505738 | 1 | 1.2 |  |
| rui:team-grid | PASS | 518301 / 517677 / 517506 | 516670 / 515150 / 515490 | 0.999 | 1.85 |  |
| rui:terminal-simulator | PASS | 518358 / 517795 / 517498 | 518374 / 517859 / 517639 | 1 | 1.64 |  |
| rui:text-animator | PASS | 18306 / 26973 / 26976 | 20739 / 27034 / 26998 | 1 | 10.46 |  |
| rui:text-reveal-shader | PASS | 518400 / 518277 / 517910 | 518400 / 518283 / 517938 | 1 | 0.09 |  |
| rui:timeline-steps | PASS | 518399 / 518317 / 518210 | 518400 / 518310 / 518261 | 1 | 3.68 |  |
| rui:title-card | PASS | 518397 / 518168 / 518225 | 518400 / 518295 / 518053 | 1 | 4.5 |  |
| rui:topographic-lines-bg | PASS | 518400 / 515489 / 510557 | 518400 / 518400 / 518400 | 1 | 2.91 |  |
| rui:tracking-in | PASS | 11447 / 11607 / 11613 | 11378 / 11546 / 11527 | 1 | 12.11 |  |
| rui:transcript-scroll | WEAK | 2190 / 2164 / 1810 | 2491 / 2477 / 2590 | 0.799 | 60.72 | part of it looks different in the downloaded video (up to about 79% of the animation area differs from the preview). |
| rui:transition-blinds | WEAK | 518400 / 518400 / 518400 | 518400 / 518400 / 518400 | 1 | 65.69 | part of it looks different in the downloaded video (up to about 50% of the animation area differs from the preview). |
| rui:transition-card-flip | PASS | 518400 / 518400 / 518400 | 518400 / 518400 / 518400 | 1 | 1.38 |  |
| rui:transition-circle-reveal | WEAK | 518400 / 518400 / 518400 | 518400 / 518400 / 518400 | 1 | 71.12 | part of it looks different in the downloaded video (up to about 50% of the animation area differs from the preview). |
| rui:transition-clock-wipe | PASS | 518400 / 518400 / 518400 | 518400 / 518400 / 518400 | 1 | 1.38 |  |
| rui:transition-fade | PASS | 518400 / 518400 / 518400 | 518400 / 518400 / 518400 | 1 | 1.38 |  |
| rui:transition-light-leak | PASS | 518400 / 518400 / 518400 | 518400 / 518400 / 518400 | 1 | 1.38 |  |
| rui:transition-liquid-warp | PASS | 518400 / 518400 / 518400 | 518400 / 518400 / 518400 | 1 | 3.24 |  |
| rui:transition-morph-shape | WEAK | 518400 / 518400 / 518400 | 518400 / 518400 / 518400 | 1 | 52.16 | part of it looks different in the downloaded video (up to about 35% of the animation area differs from the preview). |
| rui:transition-slide | PASS | 518400 / 518400 / 518400 | 518400 / 518400 / 518400 | 1 | 1.38 |  |
| rui:transition-whip-pan | PASS | 518400 / 518400 / 518400 | 518400 / 518400 / 518400 | 1 | 1.38 |  |
| rui:transition-wipe | PASS | 518400 / 518400 / 518400 | 518400 / 518400 / 518400 | 1 | 1.38 |  |
| rui:treemap-blocks | PASS | 67280 / 90286 / 90500 | 67022 / 89780 / 89743 | 1 | 3.31 |  |
| rui:typewriter | PASS | 13713 / 22556 / 23919 | 13709 / 22550 / 23911 | 1 | 3.06 |  |
| rui:v0 | PASS | 518400 / 518119 / 517735 | 518400 / 518158 / 517896 | 1 | 0.8 |  |
| rui:variable-font-morph | PASS | 10783 / 11641 / 14005 | 10759 / 11581 / 14011 | 1 | 4.3 |  |
| rui:voice-note-bubble | PASS | 13395 / 12749 / 13300 | 13361 / 12519 / 13106 | 1 | 2.79 |  |
| rui:waterfall-chart | PASS | 9670 / 17093 / 20210 | 9781 / 17133 / 20197 | 1 | 6.35 |  |
| rui:wave-text | PASS | 10524 / 10559 / 10530 | 10244 / 10219 / 10266 | 1 | 7.17 |  |
| rui:weather-card | PASS | 518396 / 517908 / 517600 | 518399 / 517999 / 517729 | 1 | 2.65 |  |
| rui:word-pop-captions | PASS | 10709 / 8891 / 15058 | 10724 / 8863 / 15176 | 1 | 3.08 |  |
| rui:zoom-through | PASS | 518400 / 518400 / 518400 | 518400 / 518400 / 518400 | 1 | 1.76 |  |
| share-sheet-carousel | PASS | 164160 / 163608 / 161243 | 164160 / 163346 / 160148 | 0.997 | 8.78 |  |
| skeleton-reveal | PASS | 518400 / 518400 / 518400 | 518400 / 518372 / 518355 | 1 | 1.11 |  |
| slack-notification-ad | PASS | 160840 / 119554 / 99710 | 158790 / 120378 / 97512 | 0.993 | 3.77 |  |
| slot-machine-roll | PASS | 518400 / 518365 / 518352 | 518400 / 518364 / 518343 | 1 | 1.07 |  |
| snow | PASS | 2292 / 2225 / 2211 | 2399 / 2347 / 2241 | 0.993 | 5.31 |  |
| social-proof-card | PASS | 518043 / 509962 / 509263 | 517926 / 510373 / 509706 | 1 | 1.18 |  |
| spain-map | WEAK | 274129 / 276556 / 512186 | 237355 / 265747 / 508562 | 0.958 | 5.31 | part of it looks different in the downloaded video (up to about 7% of the animation area differs from the preview). |
| spiral-galaxy | PASS | 518400 / 515139 / 511020 | 518400 / 518012 / 511922 | 1 | 1.92 |  |
| spring-pop | PASS | 478773 / 507571 / 518400 | 477221 / 503289 / 518400 | 0.998 | 0.76 |  |
| stagger-lattice | PASS | 518400 / 518400 / 518400 | 518400 / 518400 / 518400 | 1 | 2.24 |  |
| staggered-fade-up | PASS | 2760 / 2789 / 2879 | 2706 / 2736 / 2838 | 1 | 2.21 |  |
| starfield | PASS | 185 / 165 / 163 | 337 / 290 / 266 | 0.963 | 19.16 |  |
| sticky-mock-swap | PASS | 453671 / 444443 / 451823 | 450942 / 445710 / 447782 | 0.987 | 2.79 |  |
| stop-motion-cadence | WEAK | 518400 / 518385 / 514601 | 518400 / 518400 / 518400 | 0.995 | 4.89 | part of it looks different in the downloaded video (up to about 3% of the animation area differs from the preview). |
| svg-line-draw-loader | WEAK | 518400 / 518338 / 518309 | 518400 / 518308 / 518261 | 1 | 10.47 | part of it looks different in the downloaded video (up to about 5% of the animation area differs from the preview). |
| swirl-vortex | PASS | 12723 / 508624 / 518398 | 17422 / 518400 / 518400 | 0.745 | 6.41 |  |
| tabs-slide-indicator | PASS | 518400 / 518400 / 518382 | 518400 / 518367 / 518343 | 1 | 1.39 |  |
| text-shimmer | PASS | 13792 / 13781 / 13770 | 13807 / 13807 / 13795 | 1 | 3.3 |  |
| text-state-swap | PASS | 518400 / 518330 / 518316 | 518400 / 518288 / 518244 | 1 | 0.49 |  |
| thermal-distortion | PASS | 518400 / 518400 / 518399 | 518400 / 518400 / 518400 | 1 | 1.73 |  |
| thread-message-stack | WEAK | 518400 / 518352 / 510867 | 496994 / 495163 / 486715 | 0.959 | 27.19 | part of it looks different in the downloaded video (up to about 27% of the animation area differs from the preview). |
| tiktok-follow | PASS | 9456 / 8516 / 8141 | 9446 / 8131 / 8207 | 1 | 5.14 |  |
| tilt-card | WEAK | 26673 / 17291 / 23207 | 27121 / 25389 / 24814 | 0.778 | 16.27 | part of it looks different in the downloaded video (up to about 8% of the animation area differs from the preview). |
| top-down-letters | PASS | 518400 / 518114 / 518058 | 518400 / 518174 / 518088 | 1 | 3.04 |  |
| tpl:free:bar-chart-anim | WEAK | 518227 / 518132 / 518183 | 518400 / 518127 / 518275 | 1 | 87.42 | part of it looks different in the downloaded video (up to about 91% of the animation area differs from the preview). |
| tpl:free:bounce-in-headline | PASS | 518400 / 518247 / 518229 | 518400 / 518400 / 518280 | 1 | 0.5 |  |
| tpl:free:brush-stroke-reveal | PASS | 518400 / 518283 / 518151 | 518400 / 518289 / 518163 | 1 | 0.53 |  |
| tpl:free:camera-shake | PASS | 518390 / 517962 / 518192 | 518400 / 518354 / 518315 | 1 | 1.57 |  |
| tpl:free:card-flip-transition | WEAK | 518399 / 283331 / 491372 | 518400 / 252749 / 518240 | 0.738 | 105.86 | part of it looks different in the downloaded video (up to about 98% of the animation area differs from the preview). |
| tpl:free:chapter-title | PASS | 518400 / 517735 / 517890 | 518400 / 517801 / 518092 | 1 | 0.77 |  |
| tpl:free:character-jumping | PASS | 518400 / 518400 / 518400 | 518400 / 518400 / 518400 | 1 | 0.77 |  |
| tpl:free:community-chat | WEAK | 506050 / 155747 / 501624 | 504017 / 152203 / 500659 | 0.951 | 9.39 | part of it looks different in the downloaded video (up to about 8% of the animation area differs from the preview). |
| tpl:free:end-card | PASS | 9181 / 513033 / 515929 | 8098 / 513961 / 515809 | 0.916 | 4.25 |  |
| tpl:free:eye-reveal | PASS | 512966 / 513309 / 505292 | 513081 / 513421 / 505337 | 1 | 0.19 |  |
| tpl:free:fireworks-burst | PASS | 518328 / 517915 / 517624 | 518318 / 517996 / 517922 | 1 | 0.24 |  |
| tpl:free:flip-page-transition | WEAK | 518400 / 518400 / 512529 | 518400 / 518400 / 476347 | 0.934 | 49.82 | part of it looks different in the downloaded video (up to about 30% of the animation area differs from the preview). |
| tpl:free:four-tone-mono-titler | PASS | 518396 / 518400 / 518400 | 518400 / 518400 / 518400 | 1 | 1.04 |  |
| tpl:free:glitch-text | PASS | 518174 / 518344 / 518176 | 518192 / 518348 / 518397 | 1 | 3.55 |  |
| tpl:free:gradient-text-sweep | PASS | 515350 / 512034 / 514348 | 506558 / 512204 / 518396 | 0.999 | 3.42 |  |
| tpl:free:ink-spread-transition | PASS | 518400 / 518351 / 518263 | 518400 / 518201 / 518215 | 1 | 1.1 |  |
| tpl:free:kinetic-word-stack | PASS | 517091 / 514368 / 518142 | 516871 / 514439 / 518265 | 1 | 0.97 |  |
| tpl:free:kpi-counter | PASS | 500017 / 443471 / 444655 | 427554 / 426743 / 444131 | 0.894 | 2.91 |  |
| tpl:free:line-chart-anim | PASS | 518097 / 518055 / 518107 | 518164 / 518091 / 518205 | 1 | 0.83 |  |
| tpl:free:logo-blur-reveal | PASS | 518400 / 518216 / 518220 | 518400 / 518196 / 518245 | 1 | 0.61 |  |
| tpl:free:logo-bounce-drop | PASS | 518333 / 517809 / 517917 | 518282 / 517835 / 517945 | 1 | 0.9 |  |
| tpl:free:logo-mask-wipe | PASS | 518400 / 518398 / 518326 | 518400 / 518400 / 518368 | 1 | 2.52 |  |
| tpl:free:logo-split-reveal | PASS | 518337 / 517931 / 517966 | 518288 / 517970 / 518038 | 1 | 0.5 |  |
| tpl:free:logo-stroke-draw | PASS | 518400 / 518400 / 518303 | 518400 / 518400 / 518304 | 1 | 2.08 |  |
| tpl:free:loop-grid-wave | PASS | 511247 / 508044 / 510830 | 510520 / 507983 / 510520 | 1 | 1.05 |  |
| tpl:free:lower-third-glass-card | WEAK | 502837 / 496017 / 496397 | 39820 / 476029 / 509983 | 0.072 | 3.07 | the downloaded video shows a different amount of the animation than the preview. |
| tpl:free:neon-sign | PASS | 518400 / 518025 / 513111 | 518400 / 518109 / 512694 | 1 | 0.22 |  |
| tpl:free:parallax-pan | PASS | 413046 / 410250 / 326119 | 412257 / 410294 / 328270 | 0.999 | 1.42 |  |
| tpl:free:particle-snow | PASS | 148298 / 293387 / 517837 | 131506 / 261618 / 517947 | 0.953 | 1.81 |  |
| tpl:free:pencil-draw | PASS | 518023 / 516595 / 516015 | 517982 / 516578 / 515810 | 1 | 0.7 |  |
| tpl:free:pixel-candlestick-ohlc | PASS | 515273 / 514933 / 518174 | 516479 / 516820 / 518400 | 1 | 2.81 |  |
| tpl:free:pixel-mosaic-transition | WEAK | 518400 / 398705 / 518400 | 518400 / 357031 / 515718 | 0.852 | 16.52 | part of it looks different in the downloaded video (up to about 12% of the animation area differs from the preview). |
| tpl:free:pixel-typewriter-quote | PASS | 517580 / 518400 / 517818 | 517542 / 518400 / 517913 | 1 | 3.02 |  |
| tpl:free:pixel-waterfall-cycle | PASS | 395371 / 506453 / 518055 | 443490 / 508834 / 517959 | 0.787 | 5.12 |  |
| tpl:free:pourover-drip-fill-gauge | PASS | 518400 / 518400 / 518399 | 518400 / 518400 / 518400 | 1 | 3.72 |  |
| tpl:free:racing-chart | PASS | 79302 / 518109 / 517419 | 78986 / 518130 / 518243 | 0.991 | 2.27 |  |
| tpl:free:scramble-text | PASS | 517253 / 518046 / 518196 | 516829 / 518202 / 518273 | 1 | 0.87 |  |
| tpl:free:shatter-reveal | PASS | 518345 / 518292 / 518305 | 518335 / 518400 / 518304 | 1 | 3.82 |  |
| tpl:free:slide-wipe | PASS | 518395 / 518346 / 518400 | 518400 / 518400 / 518400 | 1 | 1.35 |  |
| tpl:free:social-reel | WEAK | 126432 / 15297 / 163339 | 485165 / 370518 / 497172 | 0.063 | 21.19 | the downloaded video shows a different amount of the animation than the preview. |
| tpl:free:split-screen | PASS | 265465 / 264145 / 268497 | 265443 / 264108 / 267839 | 0.999 | 0.79 |  |
| tpl:free:starfield | PASS | 518400 / 516983 / 516954 | 518400 / 517114 / 517072 | 1 | 1.32 |  |
| tpl:free:text-mask-reveal | PASS | 518395 / 518264 / 518151 | 480310 / 518172 / 517973 | 0.941 | 5.17 |  |
| tpl:free:thinking-bubble | PASS | 518400 / 518397 / 518178 | 518400 / 518397 / 518175 | 1 | 0.31 |  |
| tpl:free:transition-circle-wipe | WEAK | 518363 / 518228 / 518281 | 518396 / 286452 / 518373 | 0.591 | 19.08 | the downloaded video shows a different amount of the animation than the preview. |
| tpl:free:typewriter | PASS | 509411 / 509009 / 486932 | 509048 / 508718 / 486309 | 1 | 0.07 |  |
| tpl:free:wave-hello | PASS | 518400 / 518325 / 518387 | 518400 / 518194 / 518375 | 1 | 0.84 |  |
| tpl:free:wave-text | PASS | 335853 / 518259 / 518299 | 325363 / 518261 / 518329 | 0.989 | 0.73 |  |
| tpl:free:whip-pan | PASS | 514537 / 518400 / 518400 | 514125 / 518400 / 518400 | 0.999 | 1.13 |  |
| tpl:rve:animated-list | PASS | 6269 / 6242 / 6255 | 6205 / 6210 / 6202 | 1 | 16.69 |  |
| tpl:rve:animated-text | PASS | 1351 / 2685 / 3542 | 1367 / 2675 / 3524 | 1 | 16.37 |  |
| tpl:rve:area-chart | PASS | 446598 / 363811 / 516180 | 435471 / 330030 / 514852 | 0.934 | 1.52 |  |
| tpl:rve:bounce-text | PASS | 41763 / 41792 / 41810 | 41743 / 41741 / 41742 | 1 | 2.6 |  |
| tpl:rve:bubble-pop-text | PASS | 10940 / 11454 / 11436 | 10921 / 11349 / 11256 | 1 | 5.66 |  |
| tpl:rve:card-flip | PASS | 30252 / 30298 / 30299 | 29929 / 29928 / 29928 | 1 | 1.51 |  |
| tpl:rve:chart-animation | PASS | 449120 / 377276 / 516855 | 438253 / 344525 / 515530 | 0.937 | 1.74 |  |
| tpl:rve:cinematic-title-intro | PASS | 518392 / 518025 / 518154 | 518378 / 517987 / 518164 | 1 | 1.01 |  |
| tpl:rve:circular-progress | PASS | 3996 / 3532 / 4425 | 4055 / 3490 / 4326 | 1 | 6.53 |  |
| tpl:rve:clock-wipe | PASS | 425130 / 322593 / 518303 | 425289 / 310312 / 518384 | 0.986 | 0.83 |  |
| tpl:rve:comparison-chart | PASS | 448541 / 368034 / 516994 | 436107 / 331169 / 515707 | 0.93 | 1.67 |  |
| tpl:rve:countdown-intro | PASS | 517907 / 517986 / 518238 | 517912 / 517986 / 518221 | 1 | 0.35 |  |
| tpl:rve:countdown-timer | PASS | 518399 / 518399 / 518399 | 518400 / 518400 / 518400 | 1 | 0.34 |  |
| tpl:rve:credits-roll | PASS | 518399 / 518356 / 518353 | 518400 / 518232 / 518339 | 1 | 0.4 |  |
| tpl:rve:cross-dissolve | PASS | 518359 / 518237 / 518327 | 518362 / 518257 / 518344 | 1 | 0.36 |  |
| tpl:rve:donut-chart | PASS | 449196 / 367294 / 517219 | 436750 / 330260 / 515895 | 0.931 | 1.78 |  |
| tpl:rve:fade-through-black | PASS | 517694 / 518400 / 518286 | 517478 / 518400 / 518254 | 1 | 0.67 |  |
| tpl:rve:film-burn | WEAK | 518298 / 518233 / 518285 | 517252 / 488315 / 389386 | 0.823 | 39.54 | part of it looks different in the downloaded video (up to about 67% of the animation area differs from the preview). |
| tpl:rve:floating-bubble-text | WEAK | 13538 / 13540 / 13544 | 13531 / 13534 / 13531 | 1 | 63.56 | part of it looks different in the downloaded video (up to about 91% of the animation area differs from the preview). |
| tpl:rve:gallery-grid | PASS | 518388 / 518384 / 518395 | 518392 / 518382 / 518400 | 1 | 0.82 |  |
| tpl:rve:geometric-patterns | PASS | 259857 / 247290 / 480065 | 238773 / 251843 / 486048 | 0.988 | 0.62 |  |
| tpl:rve:gradient-shift | PASS | 174849 / 416566 / 518400 | 323652 / 399023 / 518400 | 0.713 | 0.98 |  |
| tpl:rve:grid-pulse | PASS | 518024 / 518109 / 518382 | 518108 / 518054 / 518400 | 1 | 0.39 |  |
| tpl:rve:image-carousel | PASS | 518389 / 518235 / 518400 | 518392 / 518391 / 518400 | 1 | 0.56 |  |
| tpl:rve:image-comparison-slider | PASS | 497459 / 404641 / 324763 | 503367 / 408681 / 334814 | 0.981 | 0.78 |  |
| tpl:rve:image-zoom-reveal | PASS | 518400 / 518399 / 516889 | 516124 / 516120 / 516145 | 1 | 1.18 |  |
| tpl:rve:iris-transition | PASS | 389033 / 488763 / 518312 | 392762 / 494318 / 518384 | 0.994 | 0.78 |  |
| tpl:rve:letterbox-reveal | PASS | 518136 / 518237 / 518254 | 518170 / 518243 / 518249 | 1 | 0.31 |  |
| tpl:rve:line-chart | PASS | 449053 / 376848 / 516141 | 438275 / 343987 / 514886 | 0.936 | 1.53 |  |
| tpl:rve:liquid-wave | PASS | 515690 / 516038 / 518400 | 515575 / 515974 / 518400 | 1 | 0.57 |  |
| tpl:rve:logo-fade-reveal | PASS | 517026 / 517510 / 518313 | 516908 / 517446 / 518296 | 1 | 0.44 |  |
| tpl:rve:logo-glitch-reveal | PASS | 518301 / 517001 / 518316 | 518304 / 516893 / 518297 | 1 | 0.4 |  |
| tpl:rve:logo-scale-rotate | PASS | 518258 / 518067 / 518320 | 518223 / 518146 / 518352 | 1 | 0.41 |  |
| tpl:rve:logo-spin-reveal | PASS | 518368 / 517766 / 518310 | 518377 / 517391 / 518297 | 1 | 0.48 |  |
| tpl:rve:logo-typewriter | PASS | 518393 / 518351 / 518357 | 518398 / 518359 / 518366 | 1 | 0.36 |  |
| tpl:rve:lower-third | PASS | 390886 / 323014 / 515210 | 379399 / 281905 / 502134 | 0.938 | 1.05 |  |
| tpl:rve:masonry-gallery | PASS | 517960 / 518384 / 518396 | 518390 / 518382 / 518400 | 1 | 0.89 |  |
| tpl:rve:matrix-rain | PASS | 487372 / 518250 / 518391 | 484748 / 518399 / 518400 | 1 | 1.17 |  |
| tpl:rve:morph-transition | PASS | 518265 / 518224 / 518327 | 518305 / 518209 / 518320 | 1 | 0.37 |  |
| tpl:rve:notification-pop | PASS | 377800 / 302823 / 512685 | 365249 / 268155 / 500574 | 0.945 | 1.16 |  |
| tpl:rve:particle-explosion | PASS | 6115 / 5675 / 4733 | 6462 / 6017 / 5089 | 1 | 9.41 |  |
| tpl:rve:photo-stack | PASS | 518391 / 518339 / 518339 | 518393 / 518342 / 518337 | 1 | 0.45 |  |
| tpl:rve:picture-in-picture | PASS | 344221 / 300924 / 511181 | 309148 / 266213 / 509447 | 0.965 | 0.65 |  |
| tpl:rve:pie-chart | PASS | 449302 / 367727 / 517277 | 436822 / 330390 / 515983 | 0.93 | 1.55 |  |
| tpl:rve:polaroid-frame | PASS | 518400 / 518382 / 518388 | 518385 / 518327 / 518326 | 1 | 0.42 |  |
| tpl:rve:popping-text | PASS | 4406 / 7051 / 7030 | 4329 / 7076 / 7055 | 1 | 14.47 |  |
| tpl:rve:progress-bars | PASS | 446882 / 364937 / 514244 | 433541 / 326388 / 512931 | 0.925 | 1.51 |  |
| tpl:rve:progress-steps | PASS | 387436 / 317633 / 515054 | 375243 / 278398 / 501975 | 0.939 | 1.17 |  |
| tpl:rve:pulsing-text | PASS | 5260 / 5569 / 5591 | 5941 / 6368 / 6119 | 0.992 | 10.43 |  |
| tpl:rve:push-transition | PASS | 162455 / 374854 / 518313 | 179041 / 368534 / 518384 | 0.956 | 0.89 |  |
| tpl:rve:quote-card | PASS | 518274 / 518001 / 518032 | 518281 / 518129 / 518176 | 1 | 0.49 |  |
| tpl:rve:rotating-carousel | PASS | 374177 / 301470 / 497578 | 361635 / 266775 / 484676 | 0.943 | 1.1 |  |
| tpl:rve:slide-text | PASS | 1972 / 1972 / 1970 | 1908 / 1883 / 1872 | 1 | 28.59 |  |
| tpl:rve:sound-wave | PASS | 14103 / 14293 / 14163 | 14638 / 14726 / 14694 | 0.995 | 7.23 |  |
| tpl:rve:spotlight-reveal | PASS | 517209 / 387822 / 518308 | 517909 / 377764 / 518320 | 0.966 | 0.86 |  |
| tpl:rve:stat-counter | PASS | 449321 / 359441 / 517342 | 436430 / 307943 / 516013 | 0.902 | 1.5 |  |
| tpl:rve:subscribe-reminder | PASS | 518239 / 517957 / 518012 | 518251 / 517993 / 518010 | 1 | 0.38 |  |
| tpl:rve:text-highlight | PASS | 387606 / 314142 / 515219 | 375403 / 280779 / 502151 | 0.951 | 1.11 |  |
| tpl:rve:title-split | PASS | 516466 / 517775 / 518043 | 514010 / 517816 / 518397 | 1 | 0.98 |  |
| tpl:rve:typewriter-subtitle | PASS | 700 / 1652 / 1384 | 694 / 1676 / 1396 | 1 | 9.65 |  |
| tpl:rve:vignette-pulse | PASS | 518217 / 518170 / 518227 | 518320 / 518208 / 518228 | 1 | 0.85 |  |
| tpl:rve:zoom-through | PASS | 518167 / 517664 / 518325 | 518227 / 518000 / 518354 | 1 | 0.46 |  |
| tpl:video:BarChartRace | PASS | 518400 / 518133 / 517132 | 518400 / 518218 / 517167 | 1 | 0.41 |  |
| tpl:video:CaptionedShort | PASS | 518347 / 515101 / 515366 | 518335 / 514747 / 515209 | 1 | 2.01 |  |
| tpl:video:KineticText | PASS | 518400 / 518271 / 518232 | 518400 / 518275 / 518209 | 1 | 1.07 |  |
| tpl:video:LineChartDraw | PASS | 518400 / 518190 / 518076 | 518400 / 518196 / 518098 | 1 | 0.31 |  |
| tpl:video:LogoIntro | WEAK | 518400 / 518400 / 518400 | 518400 / 518400 / 518400 | 1 | 14.48 | part of it looks different in the downloaded video (up to about 22% of the animation area differs from the preview). |
| tpl:video:LowerThirds | PASS | 518400 / 518339 / 518302 | 518400 / 518318 / 518295 | 1 | 1.07 |  |
| tpl:video:PromoTemplate | PASS | 518400 / 518300 / 518202 | 518400 / 518249 / 518190 | 1 | 0.55 |  |
| transitions-blur | PASS | 518236 / 518056 / 518096 | 518289 / 518171 / 518127 | 1 | 0.85 |  |
| transitions-cover | PASS | 97190 / 348952 / 517990 | 75636 / 311699 / 517519 | 0.955 | 1.53 |  |
| transitions-destruction | PASS | 518167 / 517950 / 517989 | 518192 / 518098 / 518057 | 1 | 0.94 |  |
| transitions-dissolve | PASS | 518187 / 517971 / 517976 | 518222 / 518109 / 518052 | 1 | 0.91 |  |
| transitions-distortion | PASS | 518373 / 517967 / 517924 | 518395 / 517958 / 517971 | 1 | 0.57 |  |
| transitions-grid | PASS | 518372 / 518100 / 518067 | 518395 / 518147 / 518119 | 1 | 0.51 |  |
| transitions-light | PASS | 97225 / 349184 / 518110 | 75634 / 311646 / 517606 | 0.954 | 1.57 |  |
| transitions-mechanical | PASS | 518154 / 517956 / 518006 | 518191 / 518087 / 518060 | 1 | 0.94 |  |
| transitions-other | PASS | 518216 / 518021 / 518066 | 518282 / 518168 / 518128 | 1 | 0.88 |  |
| transitions-push | PASS | 518201 / 518026 / 518065 | 518273 / 518154 / 518105 | 1 | 0.86 |  |
| transitions-radial | PASS | 517783 / 518076 / 518075 | 518197 / 518147 / 518168 | 1 | 0.89 |  |
| transitions-scale | PASS | 518216 / 518016 / 518046 | 518240 / 518128 / 518103 | 1 | 0.89 |  |
| typewriter | PASS | 518400 / 518176 / 518086 | 518400 / 518233 / 518150 | 1 | 4 |  |
| typing-indicator | PASS | 1843 / 1617 / 1840 | 1851 / 1800 / 1828 | 1 | 2.02 |  |
| ui-3d-reveal | PASS | 518309 / 518400 / 468439 | 518315 / 518400 / 469256 | 1 | 1.27 |  |
| us-map | WEAK | 325926 / 326505 / 512178 | 237403 / 285535 / 508567 | 0.8 | 23.29 | part of it looks different in the downloaded video (up to about 36% of the animation area differs from the preview). |
| us-map-bubble | WEAK | 289827 / 334513 / 512366 | 237516 / 197286 / 496961 | 0.634 | 14.6 | part of it looks different in the downloaded video (up to about 36% of the animation area differs from the preview). |
| us-map-flow | WEAK | 313090 / 315055 / 512355 | 200243 / 219823 / 425188 | 0.711 | 12.44 | part of it looks different in the downloaded video (up to about 26% of the animation area differs from the preview). |
| us-map-hex | PASS | 276740 / 279005 / 512075 | 237493 / 266825 / 508472 | 0.954 | 1.5 |  |
| vfx-anamorphic-flare | PASS | 517994 / 518028 / 518184 | 517922 / 518130 / 518305 | 1 | 1.08 |  |
| week-in-merges | PASS | 233280 / 233087 / 232985 | 233280 / 233143 / 233033 | 1 | 0.79 |  |
| whip-pan | PASS | 507237 / 190238 / 517693 | 502872 / 194215 / 517924 | 0.996 | 2.85 |  |
| world-map | WEAK | 298018 / 301966 / 490076 | 240401 / 264515 / 503589 | 0.873 | 21.02 | part of it looks different in the downloaded video (up to about 40% of the animation area differs from the preview). |
| x-post | PASS | 71148 / 74887 / 85237 | 70948 / 73508 / 84520 | 0.994 | 5.34 |  |
| yt-circle-pointer | PASS | 518351 / 518364 / 518386 | 518400 / 518400 / 518400 | 1 | 4.9 |  |
| yt-feather-highlight | PASS | 518400 / 518400 / 518400 | 518400 / 518400 / 518400 | 1 | 1.69 |  |
| yt-lcd-background | PASS | 518400 / 518400 / 518400 | 518400 / 517501 / 517595 | 1 | 12.56 |  |
| yt-logo-intro | PASS | 518400 / 518325 / 518325 | 518400 / 518272 / 518231 | 1 | 0.67 |  |
| yt-lower-third | PASS | 21565 / 21494 / 21441 | 21565 / 21476 / 21441 | 1 | 2.17 |  |
| yt-prism-title | WEAK | 30037 / 28733 / 29621 | 29673 / 28344 / 29227 | 1 | 33.52 | part of it looks different in the downloaded video (up to about 67% of the animation area differs from the preview). |
| zoom-through-transition | WEAK | 517362 / 414138 / 442985 | 516556 / 518400 / 500958 | 0.819 | 21.36 | part of it looks different in the downloaded video (up to about 43% of the animation area differs from the preview). |
