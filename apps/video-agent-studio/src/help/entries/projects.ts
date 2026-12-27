import type { HelpEntries } from '../types';

/** Project list (home screen) and the top bar shared by every screen. */
export const PROJECT_HELP: HelpEntries = {
  'external agents': {
    what: 'Lets an outside AI agent such as Claude Code, Codex or Cursor edit the same project you have open.',
    how: 'Click it, copy the connection command for your agent, and run it in that tool. Edits appear on your timeline.',
  },
  'edit keyboard shortcuts': {
    what: 'Shows every keyboard shortcut and lets you rebind them.',
    how: 'Click it, pick an action, then press the new key combination.',
  },
  'switch ui language': {
    what: 'Changes the language of the editor. English is the default.',
    how: 'Click it and choose a language. Your choice is remembered.',
  },
  'skin$': {
    what: 'Changes the editor colour skin. SmartChat is the default look.',
    how: 'Click it and pick a skin. The change applies at once and is remembered.',
  },
  'settings ·': {
    what: 'Opens settings for model providers, API keys, local AI models and defaults.',
    how: 'Click it, choose a provider, paste its key, press Test, then pick a model. The agent needs one before it can edit.',
  },
  'product library': {
    what: 'A local library of your products: name, selling points and photos, ready to reuse in any project.',
    how: 'Click New product to add one, or Import product to load a product file from another device. Pick a product when you ask the agent for a product video.',
  },
  'search projects': {
    what: 'Filters the project list as you type.',
    how: 'Type part of a project name.',
  },
  'clean up uploaded assets': {
    what: 'Deletes uploaded media that no project uses any more, to free disk space.',
    how: 'Click it and confirm. Files used by any project are kept.',
  },
  'import a .ccproj': {
    what: 'Loads a project exported from SmartChat, with its media.',
    how: 'Click it and choose a .ccproj file.',
  },
  'clean up media$': {
    what: 'Deletes uploaded media that no project uses any more.',
    how: 'Click it and confirm.',
  },
  'new project': {
    what: 'Creates an empty project and opens the editor.',
    how: 'Click it. Then drop media into the media pool or describe the video to the agent.',
  },
  'open sample project': {
    what: 'Opens the built-in sample project so you can try the editor.',
    how: 'Click the card. Changes are saved in the sample like any project.',
  },
  'rename$': { what: 'Renames this project.', how: 'Click it, type a new name and press Enter.' },
  'duplicate$': {
    what: 'Makes a full copy of this project.',
    how: 'Click it. The copy appears in the list and the original is untouched.',
  },
  'export as streaming .ccproj': {
    what: 'Saves the project and all its media into one portable file.',
    how: 'Click it and choose where to save. Import the file on another device with Import Project.',
  },
  'delete$': {
    what: 'Deletes this project.',
    how: 'Click it and confirm. This cannot be undone.',
  },
};

export const TOPBAR_HELP: HelpEntries = {
  'back to projects': { what: 'Returns to the project list. Your work is saved automatically.', how: 'Click it.' },
  'undo$': { what: 'Reverses your last edit.', how: 'Click it, or press the undo shortcut. Press repeatedly to step back further.' },
  'redo$': { what: 'Re-applies an edit you undid.', how: 'Click it, or press the redo shortcut.' },
  'design style': {
    what: 'Sets the brand look the agent and templates use for titles, captions and colours.',
    how: 'Click it and pick or edit a style. New generated graphics follow it.',
  },
  'generation tasks': {
    what: 'Lists AI generation jobs (images, video, voice, music) that are running or finished.',
    how: 'Click it to check progress, or to find the result of a job.',
  },
  'version history': {
    what: 'Shows earlier saved versions of this project.',
    how: 'Click it, pick a version to preview, and restore it if you want to go back.',
  },
  'export history': {
    what: 'Lists your past exports with their settings.',
    how: 'Click it to find or re-download a finished export.',
  },
  'toggle panel layout': {
    what: 'Switches between the available panel arrangements of the editor.',
    how: 'Click it to flip the layout, for example to give the preview or the agent more room.',
  },
  'export mp4': {
    what: 'Renders the timeline to a video file. The Export dialog also offers WebM, audio only, captions and project XML.',
    how: 'Click it, choose format, resolution and frame rate, then Export. Rendering happens in your browser or on the server.',
  },
  'export$': {
    what: 'Renders the timeline to a video file.',
    how: 'Click it, choose the format and quality, then confirm.',
  },
  'agent run inspector': {
    what: 'Shows what the agent did step by step: the tools it called and their results.',
    how: 'Click it after a run to see why a change was made, or to find where something went wrong.',
  },
};
