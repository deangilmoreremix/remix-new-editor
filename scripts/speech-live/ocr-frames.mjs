#!/usr/bin/env node
/**
 * Reads the words drawn in video frames with Tesseract (local; English data by default, OCR_LANG=eng+spa|ara|chi_sim for others; Latin letters including accents are read, other scripts are not).
 *   node scripts/speech-live/ocr-frames.mjs <langDir with eng.traineddata> <frame.png> [more.png ...]   -> JSON { file: text }
 */
import fs from 'node:fs';
import { createWorker } from 'tesseract.js';

const [langDir, ...files] = process.argv.slice(2);
if (!langDir || !files.length) { console.error('usage: ocr-frames.mjs <langDir> <frame.png>...'); process.exit(2); }
const worker = await createWorker((process.env.OCR_LANG || 'eng').split('+'), 1, { langPath: langDir, gzip: false, cachePath: langDir, logger: () => {} });
const out = {};
for (const f of files) { const r = await worker.recognize(fs.readFileSync(f)); out[f] = r.data.text.replace(/\s+/g, " ").trim(); }
await worker.terminate();
console.log(JSON.stringify(out, null, 2));
