import type { HelpEntries, HelpEntry } from '../types';

/** Settings dialog: sections, provider rows and fields. Labels are matched in lower case. */
export const SETTINGS_HELP: HelpEntries = {
  'check for updates': { what: 'Checks whether a newer SmartChat version is available.', how: 'Click it. Hosted SmartChat is updated by SmartVideo, so you normally never need this.' },
  'collapse': { what: 'Folds this section of the settings away.', how: 'Click it. Click Expand to open it again.' },
  'expand': { what: 'Opens this section of the settings.', how: 'Click it.' },
  'show': { what: 'Reveals the saved value so you can check it.', how: 'Click it. Click again to hide it.' },
  'agent brain$': { what: 'Chooses the AI model that plans and edits for you, and stores its API key.', how: 'Pick a provider, paste its key, press Test & load models, choose a model and press Save.' },
  'decision providers$': { what: 'Sets up the models used for quick decisions such as picking shots and reviewing edits.', how: 'Choose a provider and model, then save. A cheaper fast model works well here.' },
  'network proxy$': { what: 'Sends the editor\u2019s outgoing requests through a proxy server.', how: 'Enter the proxy address your network requires, then save. Leave it empty if you do not use one.' },
  'image$': { what: 'Sets the provider used to generate and edit images.', how: 'Choose a provider, paste its key and save. The agent can then create images on request.' },
  'voice / tts$': { what: 'Sets the provider used to turn text into speech for voiceovers.', how: 'Choose a provider, paste its key and save. Then ask the agent for a voiceover.' },
  'music$': { what: 'Sets the provider used to generate background music.', how: 'Choose a provider, paste its key and save. Then ask the agent for a track.' },
  'sound / sfx$': { what: 'Sets the provider used to generate sound effects.', how: 'Choose a provider, paste its key and save.' },
  'stock media$': { what: 'Connects stock footage and image libraries so the agent can search them.', how: 'Paste the key for a library and save. Licence terms are set by each library.' },
  'transcription / script editing$': { what: 'Chooses the service or local model that turns speech into text for the Transcript tab.', how: 'Pick a service and paste its key, or install a local model. Local models keep audio on your device.' },
  'default project location$': { what: 'Shows where SmartChat stores projects and uploaded media.', how: 'Read it to know where your files live. In the hosted editor this is the server\u2019s data disk.' },
  'sandbox execution$': { what: 'Controls where the agent runs code it writes, such as scripts for graphics.', how: 'Choose a runner and save. Leave the default unless you know you need another.' },
  'web scraping$': { what: 'Lets the agent read web pages for research, using the provider you choose.', how: 'Paste the key for a scraping provider and save.' },
  'social publishing$': { what: 'Connects accounts so finished videos can be posted from the editor.', how: 'Connect an account and follow its sign-in steps.' },
  'local models': { what: 'Installs and manages AI models that run on the machine hosting SmartChat, with no cloud key.', how: 'Choose a model pack and press Install. Large downloads can take a while.' },
  'vision understanding$': { what: 'Sets the model that looks at frames and images so the agent can describe and search footage.', how: 'Pick a provider and model, paste its key and save.' },
  'choose model$': { what: 'Selects the model to use from this provider.', how: 'Press Test & load models first so the list shows your available models, then pick one.' },
  'test & load models': { what: 'Checks that your key works and loads the list of models you can use.', how: 'Paste the key, then click it. If it fails, re-check the key and the address.' },
  'save$': { what: 'Saves the changes in this section.', how: 'Click it after editing. The new values apply at once.' },
  'not configured': { what: 'The field for this provider\u2019s API key.', how: 'Paste the key here. It is stored on the SmartChat server and never shown in full.' },
  'default http': { what: 'The web address SmartChat calls for this provider.', how: 'Leave the default unless you use a gateway or compatible service, then paste its address.' },
  'default claude': { what: 'The model name to use for this provider.', how: 'Leave the default, or type another model name.' },
  'default gpt': { what: 'The model name to use for this provider.', how: 'Leave the default, or type another model name.' },
};

const PROVIDER_NAMES = [
  'ofox', 'moonshot ai', 'alibaba cloud', 'zhipu ai', 'deepseek', 'stepfun', 'byteplus', 'minimax', 'xiaomi', 'mistral ai',
  'openrouter', 'orcarouter', 'requesty', 'api route', 'cheaper inference', 'opper', 'runcrate', 'agnes ai', 'google \u00B7 gemini',
] as const;

const PROVIDER_HELP: HelpEntry = {
  what: 'A model provider you can use for the agent. Each one needs its own API key.',
  how: 'Click it to open its settings, paste the key, press Test & load models, choose a model and Save.',
};
const ACCOUNT_HELP: HelpEntry = {
  what: 'Signs in with an existing subscription instead of an API key.',
  how: 'Click it and follow the sign-in steps shown. Sign-in happens on the machine running SmartChat.',
};
const LOCAL_HELP: HelpEntry = {
  what: 'A model that runs on your own machine, with no cloud key.',
  how: 'Start the local app first, then click this and enter its address.',
};

export interface HelpPattern { readonly name: string; readonly test: (text: string) => boolean; readonly entry: HelpEntry }

/** Rules for data-driven rows where listing every label would go stale. Checked after the keyed entries. */
export const HELP_PATTERNS: readonly HelpPattern[] = [
  { name: 'subscription sign-in', test: (t) => /claude code|codex|copilot|subscription sign-in/.test(t), entry: ACCOUNT_HELP },
  { name: 'local model server', test: (t) => /\(local\)/.test(t), entry: LOCAL_HELP },
  { name: 'api provider', test: (t) => PROVIDER_NAMES.some((n) => new RegExp(`\\b${n}\\b`).test(t)) || /^anthropic|^openai|^x xai|^xai/.test(t), entry: PROVIDER_HELP },
  {
    name: 'project card',
    test: (t) => /^open [^:]/.test(t) && !/^open (settings|sample|new)/.test(t),
    entry: { what: 'Opens this project in the editor.', how: 'Click it. Your work is saved automatically.' },
  },
  {
    name: 'design style preset',
    test: (t) => t === 'design style preset',
    entry: {
      what: 'A ready-made look: colours, fonts, caption style and motion that the agent and templates follow.',
      how: 'Click a style to preview it, then press Apply to project. Use Save as my style to keep your own.',
    },
  },
  {
    name: 'font choice',
    test: (t) => t === 'font choice',
    entry: { what: 'A font for titles and captions in this style.', how: 'Click it to use that font.' },
  },
  {
    name: 'zoom curve',
    test: (t) => t === 'zoom curve',
    entry: { what: 'Chooses the motion curve of an automatic zoom.', how: 'Open it and pick a curve.' },
  },
];
