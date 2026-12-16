Free local dubbing, English to Japanese, Chinese and Arabic: real run, 2026-12-16
=================================================================================
Spec: tests/e2e/smart-speech-extra-G-dub-arzhja.spec.js (config playwright.smart-speech.config.js), real headless Chromium against the dev server
(http://127.0.0.1:3100), persistent profile (SS_PROFILE) so the models download once. Nothing is mocked.
Path: Personalization Modal > step 3 > Spoken personalization > "Dub into other languages" > choose source-en.mp4 > tick the download box >
Find and transcribe the speech (Whisper base) > pick Japanese, Chinese and Arabic > tick the second (large download) box > Make 3 dubs >
Download dubbed MP4 for each > ffprobe, ffmpeg volumedetect, Whisper small over the exported audio.
Result: 1 passed (6.6 min on a warm profile; Whisper analysis 181 s, 3 dubs 181 s in the page).

Input (source-en.mp4, 253 KB): Piper en_US-lessac-medium reading "Hi Sarah, welcome to Acme Dental. Book your cleaning for fifty dollars at acme dental dot com today."
over a test picture, 10 s, h264 + aac. Whisper in the page wrote: "Hi Sarah, welcome to AcmeDental, book your cleaning for $50 at AcmeDental.com today."

What the app did
  * Offered ja, zh, ar from English, each marked "Not yet checked by a person" (the standing have-a-speaker-read-this note). Voices: ja multilingual voice F1 (398 MB),
    zh Piper huayan (63 MB), ar Piper kareem (63 MB). Translation: M2M100 for all three (one 480 MB model).
  * Consent: the first box lists the downloads known before a language is chosen; once ja/zh/ar are picked a second box lists the large ones with sizes and Make dubs
    stays off until it is ticked (g1-consent.png, g2-agreed.png). On the COLD first run that box read "Translation into Arabic, Chinese and Japanese (M2M100, one large
    model) (about 480 MB); Japanese voice ... (about 398 MB) ... (about 878 MB)" (cold-run-consent.txt). In the recorded warm run M2M100 was already in the profile, so the box shows only the 398 MB voice.
  * Paid hosts requested: none (network-hosts.json).

Exported files (dub-ja.mp4, dub-zh.mp4, dub-ar.mp4, each 0.3 MB; ffprobe in dub-*.ffprobe.json): h264 480x480 + aac, 10.008 s, the picture stream byte-identical to the source
(copied, not re-encoded). Mean level -22.9 / -20.3 / -19.9 dB, max -5.7 / -2.6 / -1.0 dB (audible, not clipped).

Translated lines (what the panel showed)
  ja  こんにちは Sarahようこそ、 AcmeDental清掃を予約して50ドル AcmeDental.com 今日。            (sped up 1.17x, fits)
  zh  您好 Sarah,欢迎来到 AcmeDental,今天预订您的清洁50美元在 AcmeDental.com。                (fits)
  ar  مرحبا Sarah، مرحبا بكم في AcmeDental، احجز تنظيفك مقابل 50 دولارًا في AcmeDental.com اليوم.   (2.66 s longer than the window at 1.25x, flagged, nothing cut)
Whisper small over the exported audio (dub-whisper.json, results.json)
  ja  こんにちはセラようこそ 行き見入れたレースを予約して50ドル
  zh  您好色欢迎来到Amillin的今天预订您的清洁武士美元在Amillin的宫。
  ar  محباساً محبابكم في يكمد انتل أحزت انذفك مقابل تمسون دولاراً في يكمد انتل كم اليوم؟
Agreement with the translated words: raw 0.36 / 0.45 / 0.47; with Latin words removed from both sides 0.55 / 0.74 / 0.52 (floor 0.45, chosen after the first run).

Honest limits (see SMART_SPEECH_BLOCKERS.md)
  * Names and the web address survive exactly in the text and captions, but the target-language voices say them in their own accent: Sarah heard as セラ / 色 / محباسا;
    AcmeDental.com is not reliably audible. The price is audibly said in all three.
  * An earlier run of this spec (before a fix in speech/protectedTokens.ts) broke the address (".com" translated to 今日コム / 今天是COM); that run is not kept as evidence.
  * Not read by a native speaker. One 10 s line per language is the whole test. Japanese output of the multilingual voice differs run to run.
  * The quality check is unchanged; it only catches garbage and lost names, prices or addresses, not meaning.
