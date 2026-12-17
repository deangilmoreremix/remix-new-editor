/**
 * Runs the REAL on-device object cut-out model (SlimSAM through Transformers.js, the same loader settings and the same call sequence as `sam.mask` in
 * localAI/ml/ml.worker.js) on a real photo, then makes the cut-out with the app's own `cutOutObject`, and checks it.
 *
 *   npx tsx scripts/check-object-cutout.mts <photo> <x> <y> [--out <dir>]
 *
 * Runs in Node (onnxruntime-node), not in a browser worker: the model, the prompt and the mask are the real ones, the speed and memory are not what a
 * visitor's browser sees. One photo and one click is a measurement of that, not a claim of accuracy on every picture.
 */
import fs from 'node:fs'; import path from 'node:path'
import { cutOutObject, forSegmentation } from '../src/features/personalization/shared/personalization/preview/objectCutout'
import type { Pixels } from '../src/features/personalization/shared/personalization/preview/photoFixes'

const [photo, xs, ys] = process.argv.slice(2)
if (!photo || !xs || !ys) { console.error('usage: npx tsx scripts/check-object-cutout.mts <photo> <x> <y> [--out <dir>]'); process.exit(2) }
const outIdx = process.argv.indexOf('--out'); const OUT = outIdx > 0 ? process.argv[outIdx + 1] : 'docs/personalization/evidence/object-cutout'
fs.mkdirSync(OUT, { recursive: true })
const ok = (m: string) => console.log('ok  ', m); const bad: string[] = []; const fail = (m: string) => { bad.push(m); console.log('FAIL', m) }
const check = (c: unknown, m: string) => (c ? ok(m) : fail(m))

const { SamModel, AutoProcessor, RawImage, env } = await import('@huggingface/transformers')
env.allowLocalModels = false; env.useBrowserCache = false
const MODEL = 'Xenova/slimsam-77-uniform'
const t0 = Date.now()
const model = await SamModel.from_pretrained(MODEL, { dtype: 'q8' } as never)
const processor = await AutoProcessor.from_pretrained(MODEL)
const loadMs = Date.now() - t0

const full = (await RawImage.read(photo)).rgba()
const src: Pixels = { data: new Uint8ClampedArray(full.data), width: full.width, height: full.height }
const { image: small, scale } = forSegmentation(src)
const raw = new RawImage(small.data, small.width, small.height, 4).rgb()
const click: [number, number] = [Math.round(Number(xs) * scale), Math.round(Number(ys) * scale)]

const t1 = Date.now()
const inputs = await processor(raw, { input_points: [[[click]]], input_labels: [[[1]]] } as never)
const out = await model(inputs)
const masks = await processor.post_process_masks(out.pred_masks, inputs.original_sizes, inputs.reshaped_input_sizes)
const scores = out.iou_scores.data as Float32Array
let best = 0; for (let i = 1; i < scores.length; i++) if (scores[i] > scores[best]) best = i
const m = masks[0]; const [, , h, w] = m.dims as number[]; const plane = w * h
const alpha = new Uint8Array(plane); for (let p = 0; p < plane; p++) if ((m.data as Uint8Array)[best * plane + p]) alpha[p] = 255
const inferMs = Date.now() - t1

const cut = cutOutObject(src, { alpha, width: w, height: h })
check(!!cut, `the model's mask became a cut-out (score ${Number(scores[best]).toFixed(2)}, load ${loadMs} ms, one click ${inferMs} ms)`)
if (cut) {
  const px = (x: number, y: number) => { const X = x - cut.box[0], Y = y - cut.box[1]; if (X < 0 || Y < 0 || X >= cut.image.width || Y >= cut.image.height) return [0, 0, 0, 0]; const i = (Y * cut.image.width + X) * 4; return Array.from(cut.image.data.slice(i, i + 4)) }
  check(px(Number(xs), Number(ys))[3] > 200, `the clicked point is kept (opaque) in the cut-out`)
  check(px(20, 20)[3] === 0, 'a far corner of the photo is transparent (outside the cut-out)')
  check(cut.coverage > 0.03 && cut.coverage < 0.5, `the object covers a plausible share of the photo (${(cut.coverage * 100).toFixed(1)}%)`)
  check(cut.image.width < src.width && cut.image.height < src.height, `the cut-out is cropped to the object (${cut.image.width}x${cut.image.height} of ${src.width}x${src.height})`)
  // Save: the cut-out on a checkerboard-ish mid grey, and the original with the object outlined, as PNG through sharp-free raw RawImage.
  const png = new RawImage(new Uint8ClampedArray(cut.image.data), cut.image.width, cut.image.height, 4)
  await png.save(path.join(OUT, 'cutout.png'))
  fs.writeFileSync(path.join(OUT, 'object-cutout.json'), JSON.stringify({ model: MODEL, dtype: 'q8', photo: path.basename(photo), click: [Number(xs), Number(ys)], score: Number(scores[best]), coverage: cut.coverage, box: cut.box, loadMs, inferMs, note: 'Real SlimSAM in Node, same call sequence as the worker; one photo, one click. Not browser timing.' }, null, 2) + '\n')
}
console.log(bad.length ? `\n${bad.length} FAILED` : '\nall ok'); process.exit(bad.length ? 1 : 0)
