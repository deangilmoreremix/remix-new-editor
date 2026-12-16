// [remix] Hover help for the home area of the Timeline Editor. Keys are lower-case labels (see helpKey in ../help-content.ts); a control
// gets its card by carrying data-help="<key>" (or a title / aria-label equal to the key). CLIPS links a key to a demo clip id from
// src/data/timelineClips.json (checked by src/cinegen/__tests__/help-coverage.test.ts).
import type { HelpEntry } from '../help-content';
import { e } from './e';

export const ENTRIES: Record<string, HelpEntry> = {
  'home all projects': e('All projects', 'Your projects.', 'Shows the grid of your projects.', ['Press All projects.']),
  'home published and analytics': e('Published & analytics', 'Your published videos and how they do.', 'Switches from the project grid to an overview of the videos you published, with a way to open each project.', ['Press Published & analytics.', 'Open a project from the list.']),
  'home project name': e('Project name', 'Name your new project.', 'Type a name of up to 100 characters. Enter creates the project, Escape cancels.', ['Type a name.', 'Press Enter or Create.']),
  'home create project': e('Create', 'Make the project and open it.', 'Creates a project with the name you typed and opens it. It is greyed out while the name is empty.', ['Type a name.', 'Press Create.']),
  'home open project': e('Open', 'Open the selected project.', 'Opens the project you clicked. It is greyed out until one is selected. Double-clicking a card does the same.', ['Click a project.', 'Press Open.']),
  'home import': e('Import', 'Not available in this window yet.', 'This button is greyed out here and does nothing.', ['Use New Project to start a project.']),
  'home export': e('Export', 'Not available in this window yet.', 'This button is greyed out here. To make a video file, open a project and use its Export tab.', ['Open a project.', 'Go to the Export tab.']),
  'home project card': e('Project', 'One of your projects.', 'Click selects it, double-click opens it. A cloud badge marks projects shared through a team.', ['Click to select.', 'Double-click or press Open to open it.']),
};

export const CLIPS: Record<string, string> = {
  'home create project': 'project-and-media',
  'home open project': 'project-and-media',
  'home all projects': 'home-published-import-export',
  'home published and analytics': 'home-published-import-export',
};
