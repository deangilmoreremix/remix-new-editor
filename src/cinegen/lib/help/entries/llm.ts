// [remix] Hover help for the llm area of the Timeline Editor. Keys are lower-case labels (see helpKey in ../help-content.ts); a control
// gets its card by carrying data-help="<key>" (or a title / aria-label equal to the key). CLIPS links a key to a demo clip id from
// src/data/timelineClips.json (checked by src/cinegen/__tests__/help-coverage.test.ts).
import type { HelpEntry } from '../help-content';
import { e } from './e';

export const ENTRIES: Record<string, HelpEntry> = {
  // --- chat composer ---
  'llm message box': e('Message box', 'Type what you want to ask or do.', 'Write your question or request here. Type @ to point at an element, / to point at a media asset or timeline clip, and Shift+Space to pick a skill. Enter sends it.', ['Click the box and type your request.', 'Use @ or / to mention elements, media or clips.', 'Press Enter, or the arrow button, to send.']),
  'llm mention item': e('Suggestion', 'Insert this item into your message.', 'The list under the message box offers the elements, media assets, clips or skills that match what you typed after @, / or Shift+Space. Choosing one puts it in the message.', ['Keep typing to narrow the list.', 'Click an item, or move with the arrow keys and press Enter.']),
  'llm enhance prompt': e('Enhance prompt', 'Let the assistant rewrite your draft.', 'Rewrites the text in the message box into a clearer request, using what it knows about your project. It replaces your draft but does not send it, so you can still edit.', ['Type a rough request in the message box.', 'Press Enhance Prompt.', 'Read the new text, change it if you like, then send it.']),
  'llm model picker': e('Model', 'Choose which AI model answers you.', 'Lists the models you can use, grouped by Claude, Codex, Gemini, Cloud and Local. The one you pick is used for your next messages.', ['Open the list.', 'Choose a model.']),
  'llm example prompt': e('Example request', 'Start from a ready-made request.', 'Puts an example request into the message box so you can see what the assistant can do. It is not sent until you press send.', ['Click an example.', 'Change the wording if you want, then send it.']),
  'llm citation link': e('Jump to moment', 'Open the media or timeline moment the answer mentions.', 'Time references in a message become links when the asset or timeline they point to exists in your project. Clicking one opens that place.', ['Click the highlighted reference in the message.']),

  // --- chat history sidebar ---
  'llm open chat history': e('Open chat list', 'Show your past chats.', 'Opens the left panel with your earlier conversations so you can go back to one or start a new one.', ['Press the button.']),
  'llm close chat history': e('Close chat list', 'Hide the chat list.', 'Closes the left panel of past chats. This covers the chat when the window is narrow.', ['Click outside the list, or press the button.']),
  'llm delete chat': e('Delete chat', 'Remove this conversation.', 'Deletes the saved conversation from the list. If it is the one you have open, the screen goes back to a blank chat.', ['Hover a chat in the list.', 'Press the small X on its right.']),

  // --- top bar ---
  'llm work mode badge': e('Work mode', 'Shows what kind of job the assistant is doing.', 'The assistant picks a mode for each request: Ask, Search, Cut or Timeline. This badge shows the one in use. Open it to leave it on Auto or force a mode.', ['Press the badge.', 'Choose Auto, or pick a mode yourself.']),
  'llm work mode auto': e('Auto mode', 'Let the assistant choose the mode.', 'Goes back to picking Ask, Search, Cut or Timeline for you based on what you write.', ['Open the mode badge.', 'Choose Auto.']),
  'llm work mode option': e('Force a mode', 'Always use this mode.', 'Overrides the automatic choice so the assistant works as Ask, Search, Cut or Timeline until you switch back to Auto.', ['Open the mode badge.', 'Pick the mode you want.']),
  'llm index list': e('Project index', 'See what the assistant can read.', 'Shows how many assets, transcripts and clips are in your project. Click one to open its list and insert an item into your message.', ['Click assets, transcripts or clips.', 'Click an entry to add it to your message.']),
  'llm index list item': e('Insert into message', 'Mention this item in your message.', 'Adds the asset or clip to the message box as a / reference, so the assistant knows exactly which one you mean.', ['Click the item.']),
  'llm close index list': e('Close list', 'Hide this list.', 'Closes the assets, transcripts or clips list.', ['Press the X.']),
  'llm analyze project audio': e('Analyze entire project', 'Study the sound of every clip.', 'Analyzes the audio of each video and audio file that has not been analyzed yet, noting delivery, emotion and pacing so the assistant can use it when cutting. It can take a while on a big project.', ['Press the button.', 'Wait for the counter to finish.']),
  'llm humanize cut': e('Humanize cut', 'Make generated cuts feel more natural.', 'When on, cuts the assistant builds snap to silences and breaths and use offset audio and picture cuts (J and L cuts) based on the analyzed audio. It affects cuts you generate after turning it on.', ['Analyze the project audio first.', 'Press the button to switch it on or off.']),

  // --- settings ---
  'llm close settings': e('Close settings', 'Close the chat settings.', 'Closes the window with the backend, model, prompt and length settings.', ['Press the X, or click outside the window.']),
  'llm backend tab': e('Backend', 'Choose where the AI runs.', 'Switches between an installed command-line assistant, Cloud (uses your key) or Local (runs on this computer). Each has its own list of models.', ['Press the backend you want.', 'Then choose a model.']),
  'llm backend choice': e('Backend', 'Choose where the AI runs.', 'Switches between an installed command-line assistant, Cloud (uses your key) or Local (runs on this computer) before you start a chat.', ['Press the backend you want.']),
  'llm system prompt': e('System prompt', 'Standing instructions for the assistant.', 'Text the assistant is given before every conversation. Use it to set tone or rules you always want followed.', ['Click the box.', 'Edit the text. It applies to your next message.']),
  'llm max tokens': e('Max tokens', 'Limit how long an answer can be.', 'Sets the most text the assistant may write in one reply. Higher allows longer answers but can cost more.', ['Drag the slider.']),
  'llm temperature': e('Temperature', 'Set how adventurous the answers are.', 'Low values give steady, predictable answers. High values give more varied, creative ones.', ['Drag the slider toward 0 for safer answers or toward 2 for more variety.']),

  // --- skills in chat ---
  'llm save skill draft': e('Save skill', 'Keep the skill the assistant just drafted.', 'Adds the drafted skill to your skills list and makes it the active skill for your chats.', ['Read the draft name and description.', 'Press Save skill.']),
  'llm skill action': e('Apply suggestion', 'Let the assistant make the change it described.', 'Carries out the plan from the message inside the app, such as adding nodes to Spaces, creating a space or editing a timeline. The text above the button says what will happen.', ['Read the line above the button.', 'Press it to apply.']),
  'llm shot list storyboards': e('Create storyboards', 'Turn this shot list into storyboard panels.', 'Sends a follow-up asking the assistant to build storyboard panels in Spaces from the shot list above, one per panel. It can only be used once per list.', ['Press the button.', 'Answer any question about combining panels.']),
  'llm shot list videos': e('Create videos', 'Turn this shot list into video clips.', 'Sends a follow-up asking the assistant to plan video clips from the shot list, with a duration for each, and then build them in Spaces. It can only be used once per list.', ['Press the button.', 'Review the clip plan it shows you.']),

  // --- editorial brief ---
  'llm brief piece type': e('Piece type', 'What kind of video this is.', 'Part of the brief the assistant cuts to, for example a trailer or an interview piece. Change it if the assistant guessed wrong.', ['Click the field and type.']),
  'llm brief audience': e('Audience', 'Who the video is for.', 'The viewers the cut is aimed at. The assistant uses it to choose what to keep.', ['Click the field and type.']),
  'llm brief tone': e('Tone', 'How the video should feel.', 'The mood of the cut, such as warm or energetic.', ['Click the field and type.']),
  'llm brief pacing': e('Pacing', 'How fast the video should move.', 'Describes the rhythm you want, which guides how long shots stay on screen.', ['Click the field and type.']),
  'llm brief duration': e('Duration (sec)', 'Target length in seconds.', 'How long the finished cut should be. The smallest value is 5 seconds.', ['Type a number of seconds.']),
  'llm brief variants': e('Variants', 'One version or three.', 'Choose whether the assistant makes a single cut or three different ones to compare.', ['Pick Single or Multiple (3).']),
  'llm brief persona': e('Persona', 'The editing style to follow.', 'Picks the kind of editor the assistant acts as, such as documentary, trailer, brand storyteller, social short-form or interview producer.', ['Open the list and choose one.']),
  'llm brief story goal': e('Story goal', 'What the video should achieve.', 'A short statement of the story or message the cut must deliver.', ['Click the box and describe the goal.']),
  'llm brief hook': e('Hook', 'How the video should open.', 'Describes the opening moment you want to grab attention.', ['Click the box and describe the opening.']),
  'llm brief reference timeline': e('Reference timeline', 'Use an existing timeline as an example.', 'Lets the assistant look at one of your timelines as a model for the new cut. Leave it on None to skip.', ['Open the list.', 'Choose a timeline, or None.']),
  'llm clarifying option': e('Answer', 'Pick the answer that fits.', 'The assistant is asking a question before it builds the cut. Choosing an option records your answer.', ['Click the option you want.']),
  'llm clarifying custom answer': e('Custom answer', 'Write your own answer.', 'Use this when none of the options fits. Your text is used as the answer to that question.', ['Click the field and type.']),
  'llm generate variants': e('Generate variants', 'Build the cut from this brief.', 'Asks the assistant to propose one or three cuts that follow the brief and the answers above, each scored and explained.', ['Check the brief and answer the questions.', 'Press the button and wait for the cuts.']),

  // --- cut plans ---
  'llm cut view paper edit': e('Paper edit', 'See the cut as a list of clips.', 'Shows each part of the proposed cut with its source file and time range, like a written edit plan.', ['Press Paper Edit.']),
  'llm cut view visual preview': e('Visual preview', 'See the cut as blocks in a row.', 'Shows the parts as numbered blocks sized by how long they run, with the times listed below.', ['Press Visual Preview.']),
  'llm cut view raw plan': e('Raw plan', 'See the plan as plain text.', 'Shows the full proposal as text, for checking the exact start and end of each part.', ['Press Raw Plan.']),
  'llm create timeline from cut': e('Create timeline', 'Build this cut as a new timeline.', 'Makes a new timeline from the proposed parts using the media in your project. Parts whose media cannot be found are skipped and reported.', ['Review the plan.', 'Press Create Timeline.', 'Press Open in Edit to work on it.']),
  'llm open cut in edit': e('Open in Edit', 'Go to the timeline made from this cut.', 'Opens the timeline that was created from this plan so you can keep editing it.', ['Press the button.']),
  'llm create combined timeline': e('Create combined timeline', 'Join all the parts into one timeline.', 'When a cut has several parts, builds one timeline that holds all of them instead of one timeline per part.', ['Press the button.']),
  'llm open combined timeline': e('Open combined timeline', 'Go to the combined timeline.', 'Opens the single timeline that was built from all the parts.', ['Press the button.']),

  // --- skill builder ---
  'llm close skill builder': e('Close skill builder', 'Close this window.', 'Closes the skill builder. Press Escape to do the same.', ['Press the X.']),
  'llm new skill': e('New skill', 'Start a new skill.', 'Opens the form for making a skill, either by describing it to the assistant or by starting blank.', ['Press New skill.', 'Describe it and press Build with AI, or choose Blank skill.']),
  'llm skill template': e('From template', 'Start from a ready-made skill.', 'Creates a copy of the template you choose and opens it for editing.', ['Open the list.', 'Choose a template.', 'Change the text, then save.']),
  'llm skill list item': e('Skill', 'Open this skill to view or edit it.', 'Selects the skill and shows its name, description and instructions on the right. The one marked Active is used in chat.', ['Click a skill in the list.']),
  'llm import skill': e('Import SKILL.md', 'Add a skill from a text file.', 'Lets you paste the contents of a SKILL.md file (a header plus instructions) and adds it to your list.', ['Press the link.', 'Paste the text and confirm.']),
  'llm skill idea': e('What should this skill do?', 'Describe the skill in your own words.', 'Optional. If you fill it in, the assistant uses it as the starting point when it drafts the skill.', ['Type a sentence about the task.', 'Press Build with AI.']),
  'llm build skill with ai': e('Build with AI', 'Let the assistant draft the skill.', 'The assistant asks a few questions and then writes a draft skill you can save.', ['Optionally describe the skill.', 'Press Build with AI.', 'Answer the questions, then save the draft.']),
  'llm blank skill': e('Blank skill', 'Start with an empty skill.', 'Adds an empty skill to the list so you can write its name, description and instructions yourself.', ['Press the button.', 'Fill in the fields and press Save.']),
  'llm skill name': e('Skill name', 'The short name of the skill.', 'Use lowercase letters, numbers and hyphens. Each skill needs its own name.', ['Click the field and type.']),
  'llm skill description': e('Skill description', 'Tell the assistant when to use it.', 'A short explanation of what the skill does. It is required, and the assistant reads it to decide when the skill applies.', ['Click the box and write one or two sentences.']),
  'llm skill instructions': e('Skill instructions', 'The steps the assistant follows.', 'The full guidance the assistant uses while the skill is active.', ['Click the box.', 'Write the steps in plain text.']),
  'llm copy skill md': e('Copy SKILL.md', 'Copy this skill as text.', 'Puts the skill on your clipboard as a SKILL.md file so you can keep it or share it.', ['Press the button.']),
  'llm delete skill': e('Delete skill', 'Remove this skill.', 'Deletes the skill from your list. Built-in skills ask for confirmation first and come back the next time skills load.', ['Press Delete.']),
  'llm save skill': e('Save', 'Save your changes to this skill.', 'Stores the name, description and instructions. A name and description are required, and the name must be unused.', ['Press Save.']),
  'llm use skill in chat': e('Use in chat', 'Save it and make it the active skill.', 'Saves the skill, sets it as the skill used in your chats and closes the builder.', ['Press Use in chat.']),
  'llm skill assistant message': e('Skill builder message', 'Reply to the skill assistant.', 'Answer its questions or describe the skill you want. Enter sends the message.', ['Type your answer.', 'Press Enter or Send.']),
};

export const CLIPS: Record<string, string> = {
  'llm message box': 'llm-composer',
  'llm mention item': 'llm-composer',
  'llm enhance prompt': 'llm-enhance-prompt',
  'llm model picker': 'llm-model-settings',
  'llm backend tab': 'llm-model-settings',
  'llm backend choice': 'llm-model-settings',
  'llm system prompt': 'llm-model-settings',
  'llm max tokens': 'llm-model-settings',
  'llm temperature': 'llm-model-settings',
  'llm close settings': 'llm-model-settings',
  'llm new skill': 'llm-skill-builder',
  'llm skill template': 'llm-skill-builder',
  'llm skill idea': 'llm-skill-builder',
  'llm build skill with ai': 'llm-skill-builder',
  'llm skill name': 'llm-skill-builder',
  'llm skill description': 'llm-skill-builder',
  'llm save skill': 'llm-skill-builder',
  'llm use skill in chat': 'llm-skill-builder',
  'llm blank skill': 'llm-skill-builder-more',
  'llm import skill': 'llm-skill-builder-more',
  'llm copy skill md': 'llm-skill-builder-more',
  'llm delete skill': 'llm-skill-builder-more',
  'llm open chat history': 'llm-chat-history',
};
