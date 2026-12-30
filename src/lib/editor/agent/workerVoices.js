/** Catalogues for the on-demand worker voices (Chatterbox, Qwen3-TTS). Built-in voices only: no reference audio, no cloning. */
export const CHATTERBOX_LANGUAGES = [['ar', 'Arabic'], ['da', 'Danish'], ['de', 'German'], ['el', 'Greek'], ['en', 'English'], ['es', 'Spanish'], ['fi', 'Finnish'], ['fr', 'French'],
  ['he', 'Hebrew'], ['hi', 'Hindi'], ['it', 'Italian'], ['ja', 'Japanese'], ['ko', 'Korean'], ['ms', 'Malay'], ['nl', 'Dutch'], ['no', 'Norwegian'], ['pl', 'Polish'],
  ['pt', 'Portuguese'], ['ru', 'Russian'], ['sv', 'Swedish'], ['sw', 'Swahili'], ['tr', 'Turkish'], ['zh', 'Chinese']];
export const CHATTERBOX_VOICES = [['default', 'Default voice — the model’s built-in voice']];
export const QWEN3_LANGUAGES = [['zh', 'Chinese'], ['en', 'English'], ['ja', 'Japanese'], ['ko', 'Korean'], ['de', 'German'], ['fr', 'French'], ['ru', 'Russian'], ['pt', 'Portuguese'], ['es', 'Spanish'], ['it', 'Italian']];
export const QWEN3_VOICES = [
  ['Ryan', 'Ryan — dynamic male, strong rhythm (English)'], ['Aiden', 'Aiden — sunny American male (English)'], ['Vivian', 'Vivian — bright young female (Chinese)'],
  ['Serena', 'Serena — warm, gentle young female (Chinese)'], ['Uncle_Fu', 'Uncle Fu — low, mellow male (Chinese)'], ['Dylan', 'Dylan — youthful Beijing male (Chinese)'],
  ['Eric', 'Eric — lively Chengdu male (Chinese)'], ['Ono_Anna', 'Ono Anna — playful female (Japanese)'], ['Sohee', 'Sohee — warm female (Korean)'],
];
/** Extra sliders the window draws for a provider: key, label, range. */
export const CHATTERBOX_EXTRAS = [
  { key: 'exaggeration', label: 'Expressiveness', min: 0.25, max: 2, step: 0.05, def: 0.5, hint: 'Higher is more dramatic and a little faster.' },
  { key: 'cfg', label: 'Pace guidance (cfg)', min: 0, max: 1, step: 0.05, def: 0.5, hint: 'Lower is slower and more deliberate.' },
];
