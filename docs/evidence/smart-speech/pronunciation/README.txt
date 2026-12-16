Piper "Schedule" heard as "Catchable": diagnosis and fix (real runs, Whisper-base as the independent recogniser)

1. Not phonemization. The wasm phonemizer the app uses gives s k ˈ ɛ d ʒ u ː l (same as espeak-ng 1.51 on the machine: skˈɛdʒuːl).
2. Not text normalization: the text reaches the voice unchanged.
3. Not only the recogniser: even Whisper-small hears the exported audio as "Kedgewell" / "Casual".
4. It is the voice. en_US-lessac-medium, same phoneme ids, default noise: Whisper-base heard "schedule" 3 of 8 (node-default-vs-lownoise.txt);
   lower noise made it worse (1 of 8), so sampling noise is not the cause; the sentence-initial s+k is weakly spoken.
   en_GB-alan-low says "shed-yool" (ʃˈɛdjuːl) and is heard as "should you".
5. Respellings (node-respellings.txt, n=8 each, same voice): "Shedule" 7/8, "Skedule" 5/8, "Sked jool" 4/8. "Skedjool" gives the SAME phonemes as "Schedule", so it cannot help.
6. The fix is a pronunciation dictionary entry (src/lib/editor/agent/pronunciationDictionary.js, built-in, Piper en_US voices only).
   Through the real app path (generateAudio vs generatePiperSpeech, same browser, n=8 each, ab-whisper-base.txt):
   with the dictionary Whisper-base heard "schedule" 8/8; without it 0/8.
Limits: one word, one voice (en_US-lessac-medium), one recogniser (Whisper-base, q8), n=8. Not tested on the other en_US voices or other words.
The written text (captions, on-screen, personalization data) is never changed; only the text sent to the voice.
IPA input is not supported by these engines; an entry written as /ipa/ is refused with that reason.
