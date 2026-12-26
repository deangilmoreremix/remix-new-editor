# Audio Studio model picker: design (approved)

## Intent
Audio Studio shows all 24 models in one always-open list. Replace it with the same
picker Image and Video studios use, so people can find a tool by the kind of audio.

## Goals
- A compact button showing the chosen model opens the picker.
- Left rail filters by provider (logo, or initials when there is no logo).
- Tabs: All, Speech, Music, SFX, Clone, Edit. Search box.

## Non-goals
- Changing other studios' pickers, the audio form, or generation.

## Constraints
- Reuse the shared picker (`src/lib/modelSelectorUI.js`); do not copy it.
- Cinema Studio, which also uses it, behaves as before.
- The `model` guided-tour and help anchors keep working.

## Grouping
- Speech (8): both MiniMax Speech, both Gemini TTS, ElevenLabs Dialogue V3, TTS Turbo 2.5, Eleven v4, Fish S2.1 Pro
- Music (5): Suno Create, MiniMax Music 3.0, Lyria 3 Pro, Lyria 3, Lyria 2
- SFX (3): Suno Generate Sounds, MM Audio V2, FLUX 3 Audio
- Clone (2): MiniMax Voice Clone, Suno Voice Cloning
- Edit (6): Suno Extend, Remix, Add Vocals, Add Instrumental, Mashup, Convert to WAV

MM Audio and FLUX 3 Audio under SFX is a judgment call.

## Approaches
1. Separate audio dropdown: isolated, but adds another picker style. Rejected.
2. Group headings on the current list: quick, stays long and always open. Rejected.
3. **Shared picker with audio entries: chosen**, matches Image and Video.

## Left to the builder
Markup details inside the existing picker design.
