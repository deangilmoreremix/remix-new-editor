/** Catalogues of the two paid cloud voices (MiniMax through MuAPI, OpenAI). Plain data on purpose: the speech registry imports it without loading any request code. */
export const VOICES = [
  ['Wise_Woman', 'Warm, mature female'], ['Calm_Woman', 'Calm female'], ['Inspirational_girl', 'Upbeat young female'],
  ['Lively_Girl', 'Lively female'], ['Friendly_Person', 'Friendly, neutral'], ['Casual_Guy', 'Casual male'],
  ['Deep_Voice_Man', 'Deep male'], ['Elegant_Man', 'Polished male'], ['Determined_Man', 'Confident male'],
  ['Patient_Man', 'Patient male'], ['Young_Knight', 'Young energetic male'], ['Imposing_Manner', 'Dramatic male'],
];

// OpenAI text-to-speech voices (gpt-4o-mini-tts). marin and cedar are OpenAI's recommended voices.
export const OPENAI_VOICES = [
  ['marin', 'Marin — natural, warm'], ['cedar', 'Cedar — natural, grounded'], ['alloy', 'Alloy — neutral'], ['ash', 'Ash — clear male'],
  ['ballad', 'Ballad — soft, expressive'], ['coral', 'Coral — bright female'], ['echo', 'Echo — calm male'], ['fable', 'Fable — storyteller'],
  ['nova', 'Nova — upbeat female'], ['onyx', 'Onyx — deep male'], ['sage', 'Sage — gentle'], ['shimmer', 'Shimmer — light female'], ['verse', 'Verse — dynamic'],
];

export const TTS_PROVIDERS = [
  ['minimax', 'MiniMax Speech HD'],
  ['openai', 'OpenAI (gpt-4o-mini-tts)'],
];

