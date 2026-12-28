import type { HelpEntries } from '../types';

/** Agent chat panel (left side of the editor). */
export const CHAT_HELP: HelpEntries = {
  'clear chat': {
    what: 'Empties the conversation with the agent. The project itself is not changed.',
    how: 'Click it and confirm to start a fresh conversation.',
  },
  'collapse smartchat agent': {
    what: 'Folds the agent panel away to give the editor more room.',
    how: 'Click it. Click the same edge again to bring the panel back.',
  },
  'open settings': {
    what: 'Opens settings so you can set up the missing model providers or keys.',
    how: 'Click it, add a key for the provider you want and press Test.',
  },
  'close$': { what: 'Dismisses this message or dialog.', how: 'Click it, or press Escape.' },
  'clean talking-head edit': {
    what: 'Starts a guided workflow that removes pauses and filler words, then syncs captions.',
    how: 'Add your talking-head clip first, then click this. The agent plans the edit and asks before big changes.',
  },
  'motion package': {
    what: 'Starts a workflow that adds titles, info cards and transitions.',
    how: 'Click it and describe the look you want. The agent builds the motion graphics on your timeline.',
  },
  'long-form highlights': {
    what: 'Starts a workflow that finds the best moments in a long recording and reshapes them into short clips.',
    how: 'Add the long video, click this, and say how many clips and what length you want.',
  },
  'product story': {
    what: 'Starts a workflow that builds a script and shots around a product\u2019s key benefits.',
    how: 'Pick a product from the Product library, click this, and review the script the agent proposes.',
  },
  'ai visual': {
    what: 'Starts a workflow that develops shots and sound from a written concept.',
    how: 'Click it and describe the idea. Needs an image or video generation provider in Settings.',
  },
  'knowledge video': {
    what: 'Starts a workflow that turns a topic into a clear explainer video.',
    how: 'Click it and give the topic and audience. The agent writes the script and builds the shots.',
  },
  'quick actions': {
    what: 'Ready-made requests: remove filler words, remove silence, jump cuts, generate captions, normalize loudness, and convert landscape to portrait.',
    how: 'Open the list and pick one. It fills the message box so you can adjust it before you send it.',
  },
  'describe what you want': {
    what: 'The message box for the agent.',
    how: 'Describe the edit or the finished video you want and press Enter. Shift+Enter adds a new line.',
  },
  'mode$': {
    what: 'Chooses how the agent applies edits. Ask mode waits for you to apply each timeline proposal. YOLO mode applies proposals automatically and only asks when key information is missing.',
    how: 'Open it and pick a mode before you send your message. Use Ask while you are learning or want to review each change.',
  },
  'current model': {
    what: 'Shows which AI model the agent uses and how much of its context window is filled.',
    how: 'Click it to switch model. Models appear once a provider is set up in Settings.',
  },
  'more tools': {
    what: 'Extra controls for the message: attach files, add references and other input tools.',
    how: 'Click it and choose a tool to add to your next message.',
  },
  'send (': {
    what: 'Sends your message to the agent. While it works this becomes a Stop button.',
    how: 'Click it, or press Enter in the message box.',
  },
};
