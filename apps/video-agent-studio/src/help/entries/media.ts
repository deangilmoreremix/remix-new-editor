import type { HelpEntries } from '../types';

/** Middle panel: tabs, media pool and the product library dialog. */
export const MEDIA_HELP: HelpEntries = {
  'my media$': {
    what: 'The media pool: every video, audio file and image in this project.',
    how: 'Drop files in, double-click one to add it to the timeline, or drag it to a specific spot.',
  },
  'sequences$': {
    what: 'Lists the timelines in this project. A project can hold several sequences.',
    how: 'Click one to open it, or create a new one to try a different cut without losing the first.',
  },
  'library$': {
    what: 'Effects, transitions, titles and templates with live previews.',
    how: 'Browse a category, hover a card to preview it, then drag it onto a clip or track.',
  },
  'transcript$': {
    what: 'The spoken words of your clips as text. Editing the text edits the video.',
    how: 'Transcribe a clip, then delete words or pauses in the text to cut them from the timeline.',
  },
  'captions$': {
    what: 'Creates and styles on-screen captions from the transcript.',
    how: 'Generate captions, then pick a caption style. Use the CC control under the preview to show or hide them.',
  },
  'skills$': {
    what: 'Reusable workflows that guide the agent, such as Livestream to Clips or Explainer Video.',
    how: 'Pick a skill; your next message to the agent follows it. You can also create your own.',
  },
  'search media': {
    what: 'Filters the media pool by file name.',
    how: 'Type part of a name.',
  },
  'semantic search': {
    what: 'Finds media by meaning, for example \u201Cperson laughing\u201D, not just by file name.',
    how: 'Click it and describe what you want. Needs the local analysis models to be installed in Settings.',
  },
  'upload media': {
    what: 'Adds video, audio or image files to the project.',
    how: 'Click it and choose files, or drag them into the pool.',
  },
  'switch to list view': {
    what: 'Switches the media pool between thumbnails and a detailed list.',
    how: 'Click it to flip the view.',
  },
  'switch to grid view': {
    what: 'Switches the media pool between thumbnails and a detailed list.',
    how: 'Click it to flip the view.',
  },
  'sort media': { what: 'Changes the order of the media pool.', how: 'Open it and choose name, date or duration.' },
  'filter media': {
    what: 'Shows only one kind of media, such as video, audio or images.',
    how: 'Open it and choose which types you want to see.',
  },
  'more actions': {
    what: 'More media pool actions: import from NAS, SMB and cloud drives, upload from your phone, add a solid colour clip, and create a folder.',
    how: 'Click it and choose an action.',
  },
  'add solid background': {
    what: 'Creates a plain colour clip you can use as a background or canvas.',
    how: 'Click it, choose a colour, then add the new item to the timeline.',
  },
  'favorites$': {
    what: 'A folder of media you starred, for quick access.',
    how: 'Star items with the star on their thumbnail, then open this folder to find them.',
  },
  'favorite:': { what: 'Stars or unstars this item.', how: 'Click the star. Starred items appear in Favorites.' },
  'review comments': {
    what: 'Shows notes left on the timeline by you or by the agent\u2019s review.',
    how: 'Click it to read comments, jump to the moment they refer to, and resolve them.',
  },
  'drop media here': {
    what: 'The empty preview area. Your video shows here once the timeline has a clip.',
    how: 'Drag a file onto it, or use Upload media.',
  },
  'click to select': {
    what: 'A media item.',
    how: 'Click to select, double-click to add it to the timeline, or drag it onto a track.',
  },
  'manage ': {
    what: 'Opens options for this media item such as rename, replace, analyse or delete.',
    how: 'Click it and choose an action.',
  },
  'retranscribe': {
    what: 'Runs speech-to-text on this item again, for example after changing the language.',
    how: 'Click it. The new transcript replaces the old one.',
  },
  'new product': {
    what: 'Starts a new product entry.',
    how: 'Fill in the name, selling points and photos, then save. It is stored on this device.',
  },
  'import product': {
    what: 'Loads a product file exported from another device.',
    how: 'Click it and choose the file.',
  },
  'search products': {
    what: 'Filters your products by name, SKU, claim or set.',
    how: 'Type a word.',
  },
};
