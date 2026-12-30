// The module HeadTTS's worker imports as its "transformersModule" (see src/lib/editor/agent/headRuntime.js).
// It loads the app's own pinned copy of Transformers.js (@huggingface/transformers 4.3.1, Apache-2.0) and points the ONNX Runtime WebAssembly
// files at the app's own copies, instead of cdn.jsdelivr.net (Transformers.js otherwise fetches the runtime from that CDN on first use).
// The three addresses arrive in the query string because the build gives the files hashed names:  ?t=<transformers.min.js>&mjs=<ort .mjs>&wasm=<ort .wasm>
const q = new URL(import.meta.url).searchParams;
const [t, mjs, wasm] = ['t', 'mjs', 'wasm'].map((k) => q.get(k));
if (!t || !mjs || !wasm) throw new Error('head-transformers.mjs needs the t, mjs and wasm addresses of the app\'s own runtime files.');
const T = await import(/* @vite-ignore */ t);
const w = T.env?.backends?.onnx?.wasm;
if (w) w.wasmPaths = { mjs, wasm };
export const { StyleTextToSpeech2Model, AutoTokenizer, Tensor, env, LogLevel } = T;
