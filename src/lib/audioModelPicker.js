// Turns audio models into entries for the shared split-pane model picker.

export const AUDIO_TABS = [
  { id: 'speech', label: 'Speech' },
  { id: 'music', label: 'Music' },
  { id: 'sfx', label: 'SFX' },
  { id: 'clone', label: 'Clone' },
  { id: 'edit', label: 'Edit' },
];

// A model missing here is still listed, under "All" only.
const MODELS_BY_TYPE = {
  speech: ['minimax-speech-2.6-turbo', 'minimax-speech-2.6-hd', 'gemini-3-1-flash-tts', 'gemini-2-5-pro-tts', 'elevenlabs-text-to-dialogue-v3', 'elevenlabs-tts-turbo-2-5', 'elevenlabs-v4', 'fish-s2-1-pro'],
  music: ['suno-create-music', 'minimax-music-3.0', 'lyria-3-pro', 'lyria-3', 'lyria-2'],
  sfx: ['suno-generate-sounds', 'mmaudio-v2-text-to-audio', 'flux-3-audio'],
  clone: ['minimax-voice-clone', 'suno-voice-clone'],
  edit: ['suno-extend-music', 'suno-remix-music', 'suno-add-vocals', 'suno-add-instrumental', 'suno-generate-mashup', 'suno-convert-to-wav'],
};

const PROVIDERS_BY_PREFIX = [
  ['minimax', 'minimax', 'MiniMax'],
  ['suno', 'suno', 'Suno'],
  ['lyria', 'google', 'Google'],
  ['gemini', 'google', 'Google'],
  ['elevenlabs', 'elevenlabs', 'ElevenLabs'],
  ['fish', 'fishaudio', 'Fish Audio'],
  ['flux', 'blackforest', 'Black Forest Labs'],
  ['mmaudio', 'mmaudio', 'MMAudio'],
];

const TYPE_BY_ID = new Map(
  Object.entries(MODELS_BY_TYPE).flatMap(([type, ids]) => ids.map((id) => [id, type])),
);

export function audioPickerEntries(models) {
  return models.map((model) => {
    const [, provider, providerName] = PROVIDERS_BY_PREFIX.find(([prefix]) => model.id.startsWith(prefix))
      || [null, 'muapi', 'Muapi'];
    const name = model.name || model.id;
    return {
      id: model.id,
      name,
      type: TYPE_BY_ID.get(model.id) || null,
      family: { provider, provider_name: providerName },
      variantIds: new Set([model.id]),
      searchText: `${name} ${model.id} ${providerName}`.toLowerCase(),
      variantsByMode: {},
    };
  });
}
