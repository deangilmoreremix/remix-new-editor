#!/usr/bin/env node
/** OCR a list of image files: node scripts/speech-live/ocr-frames.mjs <langDir with eng.traineddata> <out.json> <file>...  (prints and writes [{file, text}]). */
import fs from 'node:fs';
import { createWorker } from 'tesseract.js';
const [langDir, out, ...files] = process.argv.slice(2);
if (!langDir || !out || !files.length) { console.error('usage: ocr-frames.mjs <langDir> <out.json> <file>...'); process.exit(2); }
const worker = await createWorker([process.env.OCR_LANG || 'eng'], 1, { langPath: langDir, gzip: false, cachePath: langDir, logger: () => {} });
const res = [];
for (const f of files) { const { data } = await worker.recognize(f); res.push({ file: f, text: data.text.replace(/\s+/g, ' ').trim() }); }
await worker.terminate();
fs.writeFileSync(out, JSON.stringify(res, null, 2));
console.log(JSON.stringify(res));
