"""The two engines. Each runs in its own deployment because their pinned dependencies conflict (transformers 4.57.3 vs 5.2.0).

Only built-in voices are exposed: no reference audio, no voice cloning. Models are loaded on first use and cached in the models volume.
"""
import inspect
import os

CHATTERBOX_LANGUAGES = {
    "ar": "Arabic", "da": "Danish", "de": "German", "el": "Greek", "en": "English", "es": "Spanish", "fi": "Finnish", "fr": "French",
    "he": "Hebrew", "hi": "Hindi", "it": "Italian", "ja": "Japanese", "ko": "Korean", "ms": "Malay", "nl": "Dutch", "no": "Norwegian",
    "pl": "Polish", "pt": "Portuguese", "ru": "Russian", "sv": "Swedish", "sw": "Swahili", "tr": "Turkish", "zh": "Chinese",
}
QWEN_LANGUAGES = {"zh": "Chinese", "en": "English", "ja": "Japanese", "ko": "Korean", "de": "German", "fr": "French", "ru": "Russian", "pt": "Portuguese", "es": "Spanish", "it": "Italian"}
QWEN_SPEAKERS = {
    "Vivian": "Bright, slightly edgy young female (Chinese)", "Serena": "Warm, gentle young female (Chinese)", "Uncle_Fu": "Seasoned, low, mellow male (Chinese)",
    "Dylan": "Youthful Beijing male (Chinese)", "Eric": "Lively Chengdu male (Chinese)", "Ryan": "Dynamic male with strong rhythm (English)",
    "Aiden": "Sunny American male (English)", "Ono_Anna": "Playful Japanese female", "Sohee": "Warm Korean female",
}

# Fields a request may carry, per engine. Anything else (reference audio, clone ids...) is refused by the service.
FIELDS = {
    "chatterbox": {"text", "language", "exaggeration", "cfg"},
    "qwen3": {"text", "language", "speaker", "instruct"},
}


def describe(engine):
    if engine == "chatterbox":
        return {"engine": "chatterbox", "model": "ResembleAI/chatterbox (multilingual, MIT)", "languages": CHATTERBOX_LANGUAGES, "voices": {"default": "Built-in default voice"},
                "controls": {"exaggeration": [0.25, 2.0, 0.5], "cfg": [0.0, 1.0, 0.5]}, "outputWatermarked": True}
    if engine == "qwen3":
        return {"engine": "qwen3", "model": "Qwen/Qwen3-TTS-12Hz-1.7B-CustomVoice (Apache-2.0)", "languages": QWEN_LANGUAGES, "voices": QWEN_SPEAKERS, "controls": {"instruct": 500}}
    raise ValueError(engine)


def clean(engine, p):
    """Validate and normalise request params for an engine. Raises ValueError with a message the client can show."""
    extra = set(p) - FIELDS[engine]
    if extra:
        raise ValueError(f"Not supported by this worker: {', '.join(sorted(extra))}")
    out = {"text": str(p.get("text", "")).strip()}
    if not out["text"]:
        raise ValueError("Text is empty.")
    langs = describe(engine)["languages"]
    out["language"] = p.get("language", "en")
    if out["language"] not in langs:
        raise ValueError(f"Language {out['language']!r} is not supported by {engine}.")
    if engine == "chatterbox":
        out["exaggeration"] = max(0.25, min(2.0, float(p.get("exaggeration", 0.5))))
        out["cfg"] = max(0.0, min(1.0, float(p.get("cfg", 0.5))))
    else:
        out["speaker"] = p.get("speaker", "Ryan")
        if out["speaker"] not in QWEN_SPEAKERS:
            raise ValueError(f"Unknown speaker {out['speaker']!r}.")
        out["instruct"] = str(p.get("instruct") or "")[:500]
    return out


def make_synth(engine):
    """Returns synth(params, wav_path). The model loads on the first call."""
    from jobs import write_wav
    state = {}

    if engine == "chatterbox":
        def synth(params, path):
            if "model" not in state:
                from chatterbox.mtl_tts import ChatterboxMultilingualTTS
                kw = {"device": "cuda"}
                t3 = os.environ.get("CHATTERBOX_T3_MODEL")  # e.g. "v3" on releases that accept it
                if t3 and "t3_model" in inspect.signature(ChatterboxMultilingualTTS.from_pretrained).parameters:
                    kw["t3_model"] = t3
                state["model"] = ChatterboxMultilingualTTS.from_pretrained(**kw)
            m = state["model"]
            # No audio_prompt_path: the model's built-in default voice. Reference-audio cloning is deliberately not offered.
            wav = m.generate(params["text"], language_id=params["language"], exaggeration=params["exaggeration"], cfg_weight=params["cfg"])
            write_wav(path, wav.detach().cpu().numpy(), m.sr)
        return synth

    def synth(params, path):
        if "model" not in state:
            import torch
            from qwen_tts import Qwen3TTSModel
            state["model"] = Qwen3TTSModel.from_pretrained(os.environ.get("QWEN3_MODEL", "Qwen/Qwen3-TTS-12Hz-1.7B-CustomVoice"), device_map="cuda:0", dtype=torch.bfloat16)
        wavs, sr = state["model"].generate_custom_voice(
            text=params["text"], language=QWEN_LANGUAGES[params["language"]], speaker=params["speaker"], instruct=params["instruct"] or None)
        write_wav(path, wavs[0], sr)
    return synth
