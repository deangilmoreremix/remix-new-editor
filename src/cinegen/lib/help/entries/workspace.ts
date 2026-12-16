// [remix] Hover help for the workspace area of the Timeline Editor. Keys are lower-case labels (see helpKey in ../help-content.ts); a control
// gets its card by carrying data-help="<key>" (or a title / aria-label equal to the key). CLIPS links a key to a demo clip id from
// src/data/timelineClips.json (checked by src/cinegen/__tests__/help-coverage.test.ts).
import type { HelpEntry } from '../help-content';
import { e } from './e';

export const ENTRIES: Record<string, HelpEntry> = {
  'workspace page menu': e('Page menu', 'Choose which page to open.', 'On narrow windows the tabs fold into this menu. It lists every page with a short line about it, plus Settings.', ['Press the button.', 'Choose a page.']),
  'workspace skill builder': e('Skill builder', 'Open the skill builder.', 'Opens the window where you create and edit skills for the assistant.', ['Press Skill builder.']),
  'workspace demo clip': e('Demo clip', 'Play this short demo.', 'Loads this recording in the player on the right, with its title and a short summary.', ['Click a clip in the list.', 'Press play in the player.']),
  'workspace discard recovery': e('Discard', 'Throw away the unsaved edits.', 'Deletes the recovered edits from the editor\'s recovery store and keeps the project as last saved.', ['Press Discard.']),
  'workspace recover changes': e('Recover', 'Bring back the unsaved edits.', 'Applies the recovered edits to the saved project. You can undo it afterwards.', ['Press Recover.']),
  'workspace try again': e('Try again', 'Load the project again.', 'Makes another attempt to open the project that failed to load.', ['Press Try again.', 'If it keeps failing, press Back to projects.']),
};

export const CLIPS: Record<string, string> = {
  'workspace page menu': 'workspace-menu-recovery',
  'workspace skill builder': 'workspace-menu-recovery',
  'workspace discard recovery': 'workspace-menu-recovery',
  'workspace recover changes': 'workspace-menu-recovery',
};
