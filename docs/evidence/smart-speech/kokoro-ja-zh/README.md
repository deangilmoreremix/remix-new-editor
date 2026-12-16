# Japanese and Mandarin Kokoro voices in the browser

Result: possible, implemented, and checked end to end. 12 of the 13 voices pass; Mandarin `zf_xiaoni` fails the check and is switched off.

## Why it was blocked and what replaced it

Kokoro v1.0 needs misaki's text front end. For Japanese misaki 0.7.4 uses fugashi (MeCab, UniDic) and a cutlet style romaji table; for Mandarin it uses pypinyin, jieba and cn2an. All are Python. `kokoro-js` 1.2.1 ships all 54 voice files but only an English front end, so the voices could not be reached.

The Python front ends were read from the misaki 0.7.4 PyPI sdist (Apache-2.0) and ported to JavaScript:

| Part | Python | JavaScript | Licence |
| --- | --- | --- | --- |
| Japanese words and readings | fugashi + UniDic | `@sglkc/kuromoji` 1.1.0 (IPADIC, 17.7 MB gz, 12 files) | Apache-2.0, IPADIC NAIST notice kept |
| Japanese word grouping | `ja_words.txt` | same list, 0.5 MB gz, lazy | Apache-2.0 |
| Japanese numbers | num2kana | own port | Apache-2.0 |
| Mandarin segmentation | jieba | `jieba-wasm` 2.4.0 (4.0 MB wasm) | MIT |
| Mandarin pinyin | pypinyin | `pinyin-pro` 3.29.5 (about 1 MB) | MIT |
| Mandarin numbers | cn2an | own subset (years, percent, fractions, decimals, integers) | Apache-2.0 |
| Test only | | `opencc-js` 1.4.2 (Traditional to Simplified when scoring Whisper) | MIT AND Apache-2.0 |

No GPL, LGPL or non-commercial licence is involved (the MeCab program itself is not used; only the IPADIC data through kuromoji).

Which model: the `ja` and `zh` voices in `kokoro-js` 1.2.1 are the v1.0 voices and work with the v1.0 ONNX model the app already downloads (93 MB, shared with English), with the new front end. There is also `onnx-community/Kokoro-82M-v1.1-zh-ONNX` (Apache-2.0; int8 127 MB, fp16 164 MB, fp32 339 MB; about 100 `zf_`/`zm_` voices, a different model). It is not needed and is not used. It is a possible later option.

## Parity with the Python original

* Mandarin: all 2130 pinyin syllables map to the same Kokoro tokens as the Python code; sentence phoneme agreement 99.6% (whole-run pinyin plus jieba word lengths).
* Japanese: 96.5 to 97.8% phoneme agreement on 40 sentences. IPADIC and UniDic split and read some words differently; handled with long-vowel rules, a counter table (時 月 日 年 人 円 歳 分 本 回 個 階 割 秒), number tokens, fullwidth punctuation. Known differences: 私 (ワタシ not ワタクシ), 9時.
* Python references are in `src/lib/editor/ml/__tests__/fixtures/`; 13 unit tests cover them.

## Metric

Character similarity = 1 - CER between the test line and what Whisper-small (onnx-community/whisper-small q8, language forced to ja or zh) heard. Punctuation and spaces removed, digits written as numerals on both sides, Chinese output normalised from Traditional to Simplified (Whisper writes 點, 我們). Pass is 0.70 or more, the same threshold as the rest of the voice matrix. It was not loosened.

Test lines (a name and a number in each): `こんにちは、田中さん。今日は3時に東京駅で会いましょう。` and `你好，王明。今天下午3点，我们在北京火车站见面。`.

## Results

Node (Kokoro q8 on ONNX Runtime CPU, `node-run.json`), natural line:

| Voice | Similarity | Voice | Similarity |
| --- | --- | --- | --- |
| jf_alpha | 1.00 | zf_xiaobei | 0.95 |
| jf_gongitsune | 1.00 | zf_xiaoni | 0.25 FAIL |
| jf_nezumi | 1.00 | zf_xiaoxiao | 0.95 |
| jf_tebukuro | 1.00 | zf_xiaoyi | 1.00 |
| jm_kumo | 1.00 | zm_yunjian, zm_yunxi, zm_yunxia, zm_yunyang | 1.00 each |

Real browser, voice matrix (the app's own `generateAudio`, 13 lines): ja 5/5 at 1.0; zh 7/8 at 1.0, `zf_xiaoni` 0.4 (needs 0.7). The matrix turns `local:zf_xiaoni` off with that reason. `zf_xiaoni` was also bad in Node (0.25) and unreliable across three lines, so it is the voice, not the front end.

Real browser, full path (`tests/e2e/smart-speech-extra-N-kokoro-ja-zh.spec.js`, run per language through `run-locked.mjs`): window, Language dropdown shows Japanese and Chinese for Local, voice list shows only that language's Kokoro voices, voice library rows say "Needs download (112 MB)" before and downloaded after, the front-end size prompt (19 MB Japanese, 5 MB Mandarin) is declined first (nothing fetched), then accepted, the 93 MB model prompt, Preview, Add to timeline, MP4 export.

| Language | Voice | Preview | MP4 (ffprobe) | Whisper preview | Whisper MP4 |
| --- | --- | --- | --- | --- | --- |
| Japanese | jf_alpha | 5.4 s, mean -20.7 dB | h264 1080x1080 + aac, 8 s, mean -22.8 dB | 1.0 | 1.0 |
| Mandarin | zm_yunxi | 5.4 s, mean -23.2 dB | h264 1080x1080 + aac, 8 s, mean -25.3 dB | 1.0 | 1.0 |

Files: `N-*-window.png`, `N-*-library.png`, `N-*-preview.wav`, `N-*-final.mp4`, `results-N-*.json`, `run-log-N-*.json`, `network-hosts-N-*.json` (no paid host).

## Downloads (all behind a consent prompt that shows the size)

Japanese 19 MB (dictionary 17.7 MB + word list 0.5 MB), Mandarin 5 MB (jieba 4.0 MB + pinyin-pro about 1 MB), plus the 93 MB Kokoro model once. Dictionaries are separate lazy assets in a worker; nothing is fetched before the user says yes.

## Limits

* The Japanese dictionary is IPADIC, not the UniDic the voices were trained with: rare words, names and some compound readings can differ from the Python result.
* Latin letters in Japanese or Chinese text are spelled letter by letter. A sentence with an English brand name in Chinese scored 0.66 to 0.79 for six of eight voices; the natural line is the gate.
* Generation takes 8 to 14 s per line on CPU in Node and about 11 to 21 s in the browser (WASM); first use adds the downloads.
* Whisper word timing was declined in the browser spec: this shared sandbox kills a page that holds the voice model and the recogniser together. Timing is then estimated.
* Only Whisper checked pronunciation; no native speaker listened.
* Scripts: `scripts/speech-live/kokoroJaZhNode.mjs` (Node generate and listen).
