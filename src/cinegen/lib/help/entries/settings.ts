// [remix] Hover help for the settings area of the Timeline Editor. Keys are lower-case labels (see helpKey in ../help-content.ts); a control
// gets its card by carrying data-help="<key>" (or a title / aria-label equal to the key). CLIPS links a key to a demo clip id from
// src/data/timelineClips.json (checked by src/cinegen/__tests__/help-coverage.test.ts).
import type { HelpEntry } from '../help-content';
import { e } from './e';

export const ENTRIES: Record<string, HelpEntry> = {
  'settings muapi key': e('MuAPI key', 'The key for video, music and effects.', 'Generation runs on your own key. MuAPI powers video, music and effects. The key is kept in this browser and saved as you type.', ['Paste your MuAPI key.', 'Use the eye to check it.']),
  'settings openai key': e('OpenAI key', 'The key for chat, the Director and images.', 'OpenAI powers chat, the Director and images. The key is kept in this browser and saved as you type.', ['Paste your OpenAI key.', 'Use the eye to check it.']),
  'settings reveal key': e('Show or hide key', 'See the key you typed.', 'Switches the key field between dots and readable text. It does not change the key.', ['Press the eye to show it.', 'Press again to hide it.']),
  'settings category': e('Settings section', 'Jump to this section.', 'Scrolls the page to the section named on the button.', ['Press a section name.']),
  'settings expand sidebar': e('Expand sidebar', 'Show the section list again.', 'Opens the side list of sections that you collapsed.', ['Press the arrow.']),
  'settings app tab': e('App Settings', 'Settings for the whole app.', 'Shows your API keys, ElevenLabs and preferences. These apply across your projects.', ['Press App Settings.']),
  'settings project tab': e('Project Settings', 'Default size, speed and shape.', 'Shows the default resolution, frame rate and aspect ratio for new timelines and generated media.', ['Press Project Settings.']),
  'settings transcription engine': e('Default transcription engine', 'Which engine turns speech into text.', 'Used for background transcription when new audio or video is imported.', ['Open the list.', 'Choose an engine.']),
  'settings auto visual indexing': e('Auto visual indexing', 'Keep visual summaries up to date.', 'When on, the project\'s visual summaries are kept ready in the background so the assistant can use them.', ['Press the switch to turn it on or off.']),
  'settings analyze new imports': e('Analyze new imports automatically', 'Index new pictures and videos as they arrive.', 'When on, visual indexing is queued whenever a video or image enters the media pool.', ['Press the switch to turn it on or off.']),
  'settings background vision model': e('Background vision model', 'Model for background visual indexing.', 'Used by the automatic, project-wide visual indexing queue.', ['Open the list and choose a model.']),
  'settings cut vision model': e('Cut vision model', 'Model for cut variants.', 'Used for higher-quality visual analysis when editorial cut variants are generated.', ['Open the list and choose a model.']),
  'settings vision jobs': e('Max concurrent vision jobs', 'How many analyses run at once.', 'A number from 1 to 6. Higher values index faster but use more of your OpenAI credits at the same time.', ['Type a number from 1 to 6.']),
  'settings reduce animations': e('Reduce animations', 'Cut down on motion in the interface.', 'A preference to minimise movement throughout the app.', ['Press the switch to turn it on or off.']),
  'settings resolution preset': e('Resolution preset', 'Pick a default canvas size.', 'HD 1280 x 720, Full HD 1920 x 1080, 2K 2560 x 1440 or 4K 3840 x 2160. It is the default for new timelines and exports.', ['Press a size.']),
  'settings resolution width': e('Width', 'Canvas width in pixels.', 'Type your own width. The matching preset is highlighted when width and height equal one.', ['Type a number.']),
  'settings resolution height': e('Height', 'Canvas height in pixels.', 'Type your own height. The matching preset is highlighted when width and height equal one.', ['Type a number.']),
  'settings frame rate': e('Default frame rate', 'Frames per second.', '24, 30 or 60 fps is the default playback and render frame rate.', ['Press 24, 30 or 60.']),
  'settings default aspect ratio': e('Default aspect ratio', 'Shape of generated media.', 'Choose 16:9, 4:3, 21:9, 1:1 or 9:16 as the default shape for generated media.', ['Press a ratio.']),
};

export const CLIPS: Record<string, string> = {
  'settings muapi key': 'settings-api-keys',
  'settings openai key': 'settings-api-keys',
  'settings reveal key': 'settings-api-keys',
  'settings category': 'settings-api-keys',
  'settings app tab': 'settings-api-keys',
  'settings project tab': 'settings-project-defaults',
  'settings resolution preset': 'settings-project-defaults',
  'settings resolution width': 'settings-project-defaults',
  'settings resolution height': 'settings-project-defaults',
  'settings frame rate': 'settings-project-defaults',
  'settings default aspect ratio': 'settings-project-defaults',
};
