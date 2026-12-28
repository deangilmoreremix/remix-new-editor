import fs from 'node:fs'; import path from 'node:path';
/**
 * Second opinion for one language: generates the grid line with all 10 preset voices in Node (onnxruntime-node, same model and core code as the browser worker)
 * and writes WAVs plus s.json for scripts/speech-live/whisper-verify.mjs (run with WHISPER_MODEL=onnx-community/whisper-large-v3-turbo).
 *   SUPERTONIC_MODEL_DIR=<folder with onnx/ and voice_styles/> node --experimental-strip-types scripts/speech-live/supertonicNodeSecondOpinion.mjs hi <outDir>
 */
const R=new URL('../..',import.meta.url).pathname.replace(/\/$/,'');
const { createSupertonic, SUPERTONIC_FILES } = await import(R+'/src/features/personalization/shared/personalization/localAI/speech/providers/supertonicCore.ts');
const { GRID_LINES } = await import(R+'/scripts/speech-live/supertonicGridLines.mjs');
const ort = await import(R+'/node_modules/onnxruntime-node/dist/index.js');
const { encodeWav } = await import(R+'/src/cinegen/lib/local-ai/wav.ts');
const D=process.env.SUPERTONIC_MODEL_DIR;
const [dp,textEnc,vecEst,vocoder]=await Promise.all(SUPERTONIC_FILES.map(f=>ort.InferenceSession.create(path.join(D,f.path),{executionProviders:['cpu']})));
const tts=createSupertonic(ort,{dp,textEnc,vecEst,vocoder},JSON.parse(fs.readFileSync(D+'/onnx/tts.json','utf8')),JSON.parse(fs.readFileSync(D+'/onnx/unicode_indexer.json','utf8')));
const [lang,out]=process.argv.slice(2); fs.mkdirSync(out,{recursive:true}); const samples={};
for (const v of ['F1','F2','F3','F4','F5','M1','M2','M3','M4','M5']) {
  const voice=JSON.parse(fs.readFileSync(`${D}/voice_styles/${v}.json`,'utf8'));
  const r=await tts.synthesize(GRID_LINES[lang].text,{voice,lang});
  fs.writeFileSync(path.join(out,`a-${v}__${lang}.wav`),Buffer.from(await encodeWav(r.samples,r.sampleRate).arrayBuffer())); samples[`${v}__${lang}`]=GRID_LINES[lang].spoken; console.log(v);
}
fs.writeFileSync(path.join(out,'s.json'),JSON.stringify(samples));
