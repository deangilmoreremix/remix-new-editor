// [remix] One place that says which ONNX files need the WebGPU `shader-f16` feature. It is plain JS (with backend-rules.d.ts) because the
// worker (local-ai.worker.js, never TypeScript) and the main-thread backend choice (capabilities.ts) must agree: when they disagree, the
// size shown, the storage check and the install marker describe a different file than the one the worker really downloads.
/** The fp16 variants (`q4f16`, `fp16`, ...) need `shader-f16`; without it the session starts but returns empty output. Default is the text model's q4f16. */
export const needsShaderF16 = (webgpuDtype = "q4f16") => /f16/.test(String(webgpuDtype));
