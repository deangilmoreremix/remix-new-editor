# Eye-contact correction and in-browser lip-sync: evaluation

Checklist sections 7 (gaze) and 21 (lip-sync). Brief: "Do not mark this section complete unless a working model has been tested. ONNX Runtime Web alone does not provide lip-sync." and "Implement actual eye contact correction only if a suitable model is verified."

Evaluated 2026-12-16 from the build sandbox. Hugging Face (huggingface.co) and GitHub raw were reachable through the proxy; weights could be fetched (checked with real downloads or range requests below). Licences and file sizes were read from the primary repositories and Hugging Face file listings, not from memory.

**Decision: nothing was built. No candidate passes all of: commercial-OK licence, reachable weights, plausible in a browser, and a measurable correct effect.** No buttons, loaders or placeholders were added.

## Lip-sync candidates

| Candidate | Code / weights licence (primary source) | ONNX and size | Input / output | Browser plausibility | Weights reachable here | Verdict |
|---|---|---|---|---|---|---|
| Wav2Lip (original, Rudrabha) | README: "personal/research/non-commercial purposes only"; trained on LRS2, "any form of commercial use is strictly prohibited" | Community exports: `bluefoxcreation/Wav2lip-Onnx` 145 MB (no licence stated), `vnalex/wav2lip-256-onnx` 214 MB (licence "other") | 96x96 face crop + 16x80 mel window to 96x96 mouth-region face | Feasible size, but low resolution output needs a separate face-restoration step | Yes (HF listing) | Rejected: non-commercial. The README says a commercial HD model exists only through Sync Labs (paid API) |
| Wav2Lip-HD / HQ mirrors | Inherit the Wav2Lip terms; mirrors state none | Mirrors only | Same | Same | Yes | Rejected: same licence |
| MuseTalk 1.0 / 1.5 (TMElyralab) | HF card and README: code MIT; "trained models available for any purpose, even commercially"; but README also says other models used (whisper, sd-vae-ft-mse, DWPose, S3FD) keep their own licences and the weights were trained on HDTF plus private data, "communicate with the HDTF owner about commercialization issues" | Official release is PyTorch only (`unet.pth` 3.4 GB). Community ONNX: `DgDev91/MuseTalk-ONNX` (no licence stated): unet fp16 1.64 GB, vae_decoder fp16 99 MB, vae_encoder fp16 68 MB, whisper_encoder fp16 16 MB, face_parsing fp16 26 MB; `PranayBobade/MuseTalk_Onnx_Version` unet 1.71 GB fp32 | 256x256 latent inpainting of the lower face, Whisper features in | About 1.8 GB download and multi-GB GPU memory. A single 1.64 GB ONNX file is beyond ORT Web's practical protobuf and WASM 32-bit limits, and WebGPU is not available everywhere. Not realistic as an opt-in download for a salesperson's laptop | Yes (HF listing; not downloaded, 1.8 GB for a stack that fails the size test) | Rejected: not browser-sized, unclear ONNX provenance and licence, HDTF commercial caveat |
| LatentSync 1.6 (ByteDance) | HF card: OpenRAIL++ (use-based restrictions, commercial use allowed with conditions) | No ONNX; PyTorch `latentsync_unet.pt` plus Stable Diffusion VAE and Whisper | Diffusion UNet over video latents | Multi-step diffusion; GPU server class | Yes | Rejected: no ONNX, not browser-capable |
| SadTalker (vinthony) | HF card MIT, but the BFM / 3DMM data (`01_MorphableModel.mat`) carries its own non-commercial terms | No ONNX; several PyTorch models | Single image + audio to talking head | Not browser-sized | Yes | Rejected: not talking-in-place on the user's own recording, no ONNX |
| LAM Audio2Expression via `enconvo/avatar-lipsync-1-onnx` | Apache-2.0 (card and LICENSE; NOTICE must ship) | `lam-int8.onnx` 146 MB (range request returned 206, 65,536 bytes, so it is reachable) | `audio_waveform` `[1,32000]` (2 s, 16 kHz) to `[1,60,52]` ARKit blendshape weights at 30 fps | Runs in ORT Web | Yes | Does not meet the brief: it outputs 52 blendshape numbers to drive a 3D or rigged avatar. It does not alter the pixels of a real recorded face. Matches the brief's warning that an ONNX runtime alone is not lip-sync |
| `kingfang008/bonframe_lipsync-ONNX` | No licence stated | UNet 5-7 MB plus 737 MB VAE and a 3.8 GB weights file for HD | Undocumented | Unknown | Yes | Rejected: undocumented, unlicensed |

Existing behaviour: `src/lib/outreach/lipsync.js` already offers a paid MuAPI lip-sync (`sync-lipsync`) as an explicit opt-in. That is the working path today.

## Gaze (eye-contact) candidates

| Candidate | Licence | ONNX and size | What it does | Verdict |
|---|---|---|---|---|
| ETH-XGaze, MPIIGaze, MPIIFaceGaze via `hysts/ptgaze-*` | Code MIT (ptgaze); ETH-XGaze dataset and code CC BY-NC-SA 4.0; ETH-XGaze resnet18 is 45 MB safetensors | PyTorch weights; no ONNX in the repos checked | Estimates gaze direction. Does not edit pixels | Not a correction model; non-commercial data lineage |
| `bukuroo/GazeDetector-ONNX` (Intel Open Model Zoo gaze-estimation-adas-0002 and head pose) | Apache-2.0 | Small ONNX | Estimates gaze and head pose | Estimator only; could be used to verify a correction, not to make one |
| LivePortrait (KwaiVGI), ONNX via `myn0908/Live-Portrait-ONNX` and `warmshao/FasterLivePortrait` | Code MIT. The default pipeline uses InsightFace detection and landmark models, which carry non-commercial terms. Alternative is MediaPipe landmarks (community ComfyUI node does this) | motion_extractor 113 MB, appearance extractor 3 MB, warping_spade 421 MB (fp32), stitching modules 0.15-0.58 MB | Retargets expression and head pose from a driver. The eye module (`stitching_eye.onnx`, 580,926 bytes) is an MLP `input [1,66]` to `output [1,63]` (verified by loading it in onnxruntime 1.29 here). It changes eyelid opening, not the eyeball direction | Not a gaze-redirection model. About 540 MB for the main stack. Changing gaze would mean inventing a new editing method on top of it, which is not a verified model |
| DeepWarp, ST-ED, GazeAnimation and similar academic gaze redirection | Mostly research or non-commercial; no published ONNX found on Hugging Face (searches "gaze", "eye contact", "gaze redirection" returned only estimators, summarisers and unrelated items) | None | Real gaze redirection | No browser-ready weights exist |
| NVIDIA Maxine Eye Contact | Proprietary SDK (GPU server) | None | Real eye-contact correction | Not browser; paid or licensed |

Searched Hugging Face for "gaze+onnx", "eye+contact", "gaze+redirection". No gaze-redirection ONNX with an open licence exists there.

## What was run here

- `df -h /`: 9.1 GB free at start, 8.3 GB at the end (above the 3 GB stop line). No large weights were downloaded.
- Proxy reachability: huggingface.co and raw.githubusercontent.com returned data. Partial fetch of `lam-int8.onnx` (HTTP 206, 65,536 bytes) and full fetch of `stitching_eye.onnx` (580,926 bytes) succeeded.
- `stitching_eye.onnx` loaded in onnxruntime 1.29: input `[1,66]`, output `[1,63]`.
- Measured effect tests (iris/head-pose moving toward the camera for gaze, mouth region changing with audio for lip-sync) were NOT run, because no candidate cleared the licence and size gates that come first. Downloading 1.8 GB (MuseTalk) or running an estimator-only model would not have produced a valid pass.

## What would unblock each

- Gaze: an openly licensed (MIT or Apache-2.0, trained on commercially usable data) gaze-redirection network with an ONNX export under roughly 100 MB. Verification would be the existing MediaPipe Face Landmarker iris offsets relative to the eye corners moving toward centre after correction on a test portrait.
- Lip-sync: either (a) a commercially licensed small face-inpainting lip-sync model with a documented ONNX export (Wav2Lip-class size, with a commercial licence from the owner, e.g. the commercial HD model Sync Labs describes), or (b) accept a sub-2 GB model and WebGPU requirement after written confirmation of the HDTF and ancillary-model licences for MuseTalk, then test mouth-region difference against audio on a test face and mux a playable file.
- Paid provider fallback (not implemented): the existing opt-in MuAPI `sync-lipsync` job in `lipsync.js` (per distinct greeting audio). For gaze, a server-side provider with an eye-contact API would need: an API key held server-side, per-request credit estimate shown before sending, explicit consent to upload the face video, and the same before/after preview and likeness notice.
- Any future build must follow the existing pattern: opt-in with size and permission notice, likeness consent, before/after preview, `src/lib/outreach/modelManager.js` download and cache, `src/lib/outreach/vision/loader.js`, and the finishing pipeline.
