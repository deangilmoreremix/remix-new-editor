// [remix] Hover help for the elements area of the Timeline Editor. Keys are lower-case labels (see helpKey in ../help-content.ts); a control
// gets its card by carrying data-help="<key>" (or a title / aria-label equal to the key). CLIPS links a key to a demo clip id from
// src/data/timelineClips.json (checked by src/cinegen/__tests__/help-coverage.test.ts).
import type { HelpEntry } from '../help-content';
import { e } from './e';

export const ENTRIES: Record<string, HelpEntry> = {
  // Library: filters, folders, cards
  'elements new element': e('New Element', 'Add a character, location, prop or vehicle to your library.', 'Opens the element window. While the List Builder or Lead Generator filter is selected, it adds that web form to the video instead.', ['Press New Element.', 'Give it a name, a type and a description.', 'Add reference images and save.']),
  'elements type filter': e('Type filter', 'Show only one kind of element.', 'Filters the grid to All, Characters, Locations, Props or Vehicles. It only changes what you see, not your library.', ['Press a type to show only those elements.', 'Press All to see everything again.']),
  'elements web kind filter': e('Web element kind', 'Switch to a List Builder or Lead Generator.', 'Shows ready-made web forms you can add on top of the video, instead of the usual picture elements.', ['Press the kind you want.', 'Pick a design or the card to add it as an overlay.']),
  'elements card': e('Element card', 'One element in your library.', 'Shows its picture, type, number of views and looks, and the default look. Click opens it, Ctrl or Cmd click selects several, right-click opens a menu.', ['Click the card to open and edit it.', 'Right-click to move it to a folder or delete it.']),
  'elements folder all': e('All elements', 'Show every element.', 'Shows all your elements whatever folder they are in. The number is how many there are.', ['Press All.']),
  'elements folder unfiled': e('Unfiled', 'Show elements that are not in a folder.', 'Lists only elements you have not put in a folder yet. The number is how many there are.', ['Press Unfiled.', 'Right-click an element to move it into a folder.']),
  'elements folder': e('Folder', 'Show the elements in this folder.', 'Filters the grid to this folder. Double-click renames it, right-click offers Rename and Delete folder.', ['Click the folder to open it.', 'Double-click to rename it.']),
  'elements folder name': e('Folder name', 'Type the new folder name.', 'Renames this folder. The change is saved when you press Enter or click away; Escape cancels.', ['Type the name.', 'Press Enter.']),
  'elements folder rename': e('Rename folder', 'Change the name of this folder.', 'Turns the folder button into a text box so you can type a new name.', ['Right-click a folder and press Rename.', 'Type the name and press Enter.']),
  'elements folder delete': e('Delete folder', 'Remove this folder.', 'Deletes the folder from the list. Check the library afterwards to see where its elements are shown.', ['Right-click a folder and press Delete folder.']),
  'elements move to folder': e('Move to folder', 'File the selected elements in a folder.', 'Moves the element you right-clicked, or all selected elements, into the chosen folder. Unfiled takes them out of any folder.', ['Select one or more elements and right-click.', 'Press the folder you want.']),
  'elements delete selected': e('Delete', 'Remove the selected elements.', 'Asks you to confirm, then removes the element you right-clicked or all selected elements from the project.', ['Right-click the element.', 'Press Delete and confirm.']),
  'elements confirm delete': e('Confirm delete', 'Remove the element for good.', 'The element is permanently removed from the project once you press this.', ['Check the names listed.', 'Press Delete, or Cancel to keep them.']),
  'elements cancel delete': e('Keep elements', 'Close this without deleting.', 'Closes the message and leaves your elements as they are. Escape does the same.', ['Press Cancel.']),

  // Element window
  'elements close': e('Close', 'Close the element window.', 'Closes the window without saving what you changed in it.', ['Press the cross.']),
  'elements name': e('Element name', 'What this element is called.', 'The name shown on the card and used to find the element. It is required before you can save.', ['Type a short name such as a character or place.']),
  'elements type button': e('Element type', 'Choose character, location, prop or vehicle.', 'The type decides which reference views are made and how the element is described.', ['Press the type that fits.']),
  'elements description': e('Description', 'Describe the look in words.', 'The text used when pictures are generated for this element, so be specific about shape, colour and details that must stay the same.', ['Type the description.', 'Or use Write with an LLM below to draft it.']),
  'elements upload tab': e('Upload', 'Add your own reference images.', 'Switches to a drop area where you add pictures from your computer.', ['Press Upload.', 'Drop images or click the area.']),
  'elements generate tab': e('Generate', 'Create reference images with AI.', 'Switches to the generator, which makes reference pictures from the description.', ['Press Generate.', 'Choose a model and press the generate button.']),
  'elements remove image': e('Remove image', 'Take this picture out of the element.', 'Removes the picture from the element or from the guide images. The original file on your computer is not touched.', ['Hover the picture.', 'Press the cross.']),
  'elements upload images': e('Upload images', 'Add pictures from your computer.', 'Drop image files here or click to choose them. Several can be added at once. Large files may take a moment to prepare.', ['Drag images onto the area, or click it.', 'Wait for them to appear below.']),
  'elements continuity looks': e('Continuity looks', 'Open the 4-step element studio.', 'Switches to the larger window where one element can have several looks, such as other outfits, damage or a different time.', ['Press Continuity looks.', 'Follow the four steps.']),
  'elements delete element': e('Delete element', 'Remove this element from the project.', 'Asks you to confirm, then permanently removes the element.', ['Press Delete.', 'Confirm.']),
  'elements save element': e('Save element', 'Keep your changes.', 'Saves the element to your library. It is greyed out until there is a name, and while pictures are still being generated.', ['Fill in the name.', 'Press Save, or Create for a new element.']),

  // Element studio
  'elements studio step': e('Studio step', 'Jump to a step of the element studio.', 'The four steps are Creative brief, Build reference, Continuity looks and Approve element. You can move freely between them.', ['Press the step you want.']),
  'elements working look': e('Working look', 'Pick which look you are building.', 'Each look keeps its own reference pictures. Everything you generate or upload below goes to the look selected here.', ['Open the list and choose a look.']),
  'elements source generate': e('Generate from the brief', 'Create the sheet from your description.', 'Uses the creative brief as the text prompt for the image generator.', ['Press Generate.', 'Pick a model and generate.']),
  'elements source guide': e('Guide with images', 'Generate using your own pictures as inspiration.', 'You add pictures that guide identity, shape, materials and mood, then generate the final sheet. The guide pictures are not saved as the element.', ['Press Guide with images.', 'Add inspiration pictures.', 'Generate the sheet.']),
  'elements source upload': e('Use my images', 'Save your own pictures as the element.', 'Every picture you add becomes part of the approved reference pack as it is. Nothing new is generated.', ['Press Use my images.', 'Add your finished pictures.']),
  'elements add scripted look': e('Add scripted look', 'Add another state of this element.', 'Opens a small form for a new look, such as a new outfit or damage, based on the working look.', ['Press Add scripted look.', 'Choose a kind and name it.', 'Describe what changes.']),
  'elements look kind': e('Look kind', 'Choose what kind of change this is.', 'Wardrobe, Condition, Time / Scene or Custom. It labels the look so you can tell them apart.', ['Press the kind that fits.']),
  'elements new look name': e('New look name', 'Name the new look.', 'A short name such as the moment in the story where this look appears.', ['Type a name.']),
  'elements new look story': e('What changes in the story?', 'Describe only what is different.', 'The new look keeps the identity of the source look and changes only what you write here.', ['Describe the new state, for example a torn shirt.']),
  'elements create look': e('Create look and build references', 'Add the look and go build its pictures.', 'Adds the look to the element, selects it and takes you to the reference step to generate or upload its views.', ['Fill in the name and the story.', 'Press the button.']),
  'elements look preview': e('Open look', 'Build or edit this look.', 'Selects this look and goes to the reference step so you can work on its pictures.', ['Click the thumbnail.']),
  'elements look name': e('Look name', 'Rename this look.', 'Edits the name of the look; it is saved with the element.', ['Click the name and type.']),
  'elements look description': e('Look description', 'Edit what this look is.', 'The text used for this look when pictures are generated.', ['Click and type your changes.']),
  'elements make default': e('Make default', 'Use this look unless told otherwise.', 'Sets which look is used by default when the element is used. A different look can still be chosen on an individual Spaces node.', ['Press Make default on the look.']),
  'elements edit look references': e('Edit references', 'Work on this look\'s pictures.', 'Selects the look and goes to the reference step. It reads Build references while the look has no pictures yet.', ['Press the button.']),
  'elements remove look': e('Remove look', 'Delete this look.', 'Removes the look from the element. The first look cannot be removed.', ['Press Remove on the look.']),
  'elements review look': e('Choose default look', 'Pick which look the element uses by default.', 'The summary lists every look. Pressing one makes it the default.', ['Press the look you want as default.']),
  'elements studio back': e('Back', 'Go to the previous step.', 'Returns to the step before without losing what you did. On the first step this button reads Cancel and closes the window.', ['Press Back.']),
  'elements studio next': e('Next step', 'Go on to the next step.', 'Moves along the studio steps. It is greyed out while something is still generating or a required step is unfinished.', ['Press the button at the bottom right.']),
  'elements studio save': e('Add to production', 'Save the element to your library.', 'Saves the element with all its looks and pictures. For an existing element the button reads Save element.', ['Check the summary.', 'Press the button.']),

  // Description assistant
  'elements write with llm': e('Write with an LLM', 'Open a helper that writes the description.', 'Opens a small chat where you explain the idea in plain words and the assistant writes a description you can apply.', ['Press the bar to open it.', 'Press it again to close it.']),
  'elements assistant message': e('Tell the assistant', 'Describe the idea in your own words.', 'Your message is sent to the chosen LLM, which replies with a description. Ctrl or Cmd + Enter sends it.', ['Type what you have in mind.', 'Press Send.']),
  'elements assistant send': e('Send', 'Send your message to the assistant.', 'Sends the text to the chosen LLM. It is greyed out when the box is empty or no LLM is available.', ['Type a message.', 'Press Send.']),
  'elements use this description': e('Use this description', 'Put the assistant\'s text into the description.', 'Replaces the description field with this reply. You can still edit it afterwards.', ['Press the button under the reply you like.']),
  'elements assistant new conversation': e('New conversation', 'Start the chat again from scratch.', 'Clears the messages in this helper. The description you already applied stays.', ['Press New conversation.']),

  // Voice
  'elements voice direction': e('Voice direction', 'Describe how the character sounds.', 'Text about tone, accent and pace. It is added to video prompts when you refer to this character, and used when you design a voice.', ['Describe the voice in a sentence or two.']),
  'elements voice create or choose': e('Create or choose a voice', 'Open the voice options.', 'Opens the section with your ElevenLabs connection, sample dialogue, voice design and cloning.', ['Press the heading to open it.']),
  'elements voice sample dialogue': e('Sample dialogue', 'A line to hear in this voice.', 'The text spoken for the sample, and used when designing a voice. For voice design write 100 to 1,000 characters.', ['Type a line the character might say.']),
  'elements voice generate sample': e('Generate voice sample', 'Make audio of the sample line.', 'Creates a spoken sample with the chosen voice. If it is still being made, the button changes to check it again. This uses your ElevenLabs credits.', ['Choose a voice.', 'Type sample dialogue.', 'Press Generate voice sample.']),
  'elements voice language': e('Voice design language', 'Language of the sample dialogue.', 'Tells voice design which language the sample line is in.', ['Choose the language.']),
  'elements voice design': e('Design voices from description', 'Create voice options from your text.', 'Makes several voice previews from the voice direction and sample line. It needs both filled in and uses your ElevenLabs credits.', ['Write a voice direction and sample dialogue.', 'Press the button.', 'Listen to the previews.']),
  'elements voice use preview': e('Use this voice', 'Keep this voice preview.', 'Saves the previewed voice under the element\'s name and links it to the character.', ['Listen to a preview.', 'Press Use this voice.']),
  'elements voice clone': e('Clone voice from sample', 'Copy a voice from an audio sample.', 'Creates a voice from the attached audio sample. It appears once a sample has been added, and uses your ElevenLabs credits.', ['Add an audio sample.', 'Press the button.']),
  'elements voice remove sample': e('Remove sample', 'Detach the audio sample.', 'Removes the sample from this character. The file on your computer is untouched.', ['Press Remove sample.']),
  'elements voice audio file': e('Audio sample file', 'Use your own audio recording.', 'Lets you choose an audio file (mp3, wav, m4a and similar) as the voice sample. The button changes to Replace audio sample once one is attached.', ['Press the button.', 'Choose an audio file.']),

  // Generator
  'elements provider': e('Provider', 'Which service makes the images.', 'Choosing a provider changes the list of image models to the ones it offers.', ['Open the list and pick a provider.']),
  'elements image model': e('Image model', 'Which model draws the pictures.', 'Different models look different and may take different amounts of time or credits.', ['Open the list and pick a model.']),
  'elements generate prompt': e('Generation prompt', 'Text for the generator.', 'The text field next to Generate. Its grey hint shows the description that is used if you leave it empty.', ['Type what to generate, or leave it empty.']),
  'elements generate button': e('Generate', 'Create the reference views.', 'Starts making the reference sheet panels with the chosen model. Progress is shown while it works. It is greyed out without a description.', ['Check the description.', 'Press Generate.']),
  'elements character step': e('Character step', 'Move between casting, wardrobe and sheet.', 'A character is made in three steps: cast an actor, choose a wardrobe, build the sheet. Later steps unlock once the earlier one has a result.', ['Press a step to go back to it.']),
  'elements option count': e('Number of options', 'How many choices to generate.', 'Choose 1, 3 or 5. More options give more choice but take longer and use more credits.', ['Press 1, 3 or 5.']),
  'elements generate casting': e('Generate actors', 'Create casting options.', 'Generates the chosen number of different people from the casting brief, or takes of your reference subject if you uploaded pictures.', ['Set the number of options.', 'Press the button.']),
  'elements casting option': e('Casting option', 'Pick this actor.', 'Selects this picture as the actor to continue with. The selected one is outlined.', ['Click the picture.', 'Then press Continue to wardrobe.']),
  'elements wardrobe option': e('Wardrobe look', 'Pick this outfit.', 'Selects this picture as the approved outfit for the character sheet.', ['Click the picture.', 'Then press Build character sheet.']),
  'elements save backup': e('Save as a backup', 'Keep this result for later.', 'Puts the picture in the saved tray so it is not lost when you generate a new batch. Press again to unsave.', ['Press the bookmark on the picture.']),
  'elements regen option': e('Regenerate with notes', 'Redo only this picture.', 'Opens a box where you say what was wrong. Only this result is replaced; saved backups are never overwritten.', ['Press the arrow on the picture.', 'Write what to change.', 'Press Regenerate this image.']),
  'elements retry option': e('Retry', 'Generate this missing option again.', 'This option did not come out. Pressing retries just this one.', ['Press the box.']),
  'elements saved option use': e('Use saved option', 'Bring a saved backup back.', 'Puts the saved picture back in the selection so you can continue with it.', ['Click the saved picture.']),
  'elements saved option remove': e('Remove backup', 'Delete a saved backup.', 'Removes the picture from the saved tray.', ['Press the cross on the saved picture.']),
  'elements regen close': e('Close notes', 'Close without regenerating.', 'Closes the notes box. Nothing is changed.', ['Press the cross.']),
  'elements regen note': e('Regeneration notes', 'Say what was wrong and what must change.', 'Your note is added to the request when this one picture is generated again.', ['Type a note, or pick a quick direction below.']),
  'elements regen suggestion': e('Quick direction', 'Add a ready-made note.', 'Adds this sentence to your note.', ['Press a suggestion.']),
  'elements regen submit': e('Regenerate this image', 'Redo this picture with your note.', 'Replaces only this result using your note. It is greyed out when the note is empty or while it works.', ['Write a note.', 'Press the button.']),
  'elements continue to wardrobe': e('Continue to wardrobe', 'Go on with the chosen actor.', 'Moves to the wardrobe step with the selected actor. Their face and body stay locked.', ['Pick an actor first.', 'Press the button.']),
  'elements wardrobe description': e('Wardrobe description', 'Describe the whole outfit.', 'The outfit text used for the wardrobe options. The actor\'s face and body stay the same.', ['Describe clothes, colours and shoes.']),
  'elements choose different actor': e('Choose a different actor', 'Go back to casting.', 'Returns to the casting step so you can pick or generate another actor.', ['Press the button.']),
  'elements use current look': e('Use current look', 'Build the sheet without a new outfit.', 'Builds the character sheet from the selected actor as they are, skipping wardrobe generation.', ['Press the button.']),
  'elements generate wardrobe': e('Generate looks', 'Create outfit options.', 'Generates the chosen number of outfit pictures from your wardrobe description. It is greyed out when the description is empty.', ['Describe the outfit.', 'Press the button.']),
  'elements build character sheet': e('Build character sheet', 'Make all views from the approved outfit.', 'Generates the full reference sheet for the selected actor and outfit.', ['Select an outfit.', 'Press the button.']),
  'elements regenerate all': e('Regenerate all', 'Make every panel again.', 'Generates the whole sheet again. If some panels failed, it reads Continue Missing and only fills the gaps.', ['Press the button.']),
  'elements keep all': e('Keep all', 'Add the finished panels to the element.', 'Adds every generated panel to the element\'s reference pictures and returns to the start of the generator.', ['Check the panels.', 'Press Keep All.']),
  'elements regenerate panel': e('Regenerate panel', 'Redo this one panel.', 'Generates just this view again and replaces it.', ['Hover a panel.', 'Press the arrow.']),

  // Web element kinds
  'elements web kind open': e('Your overlay', 'Open this overlay in Edit.', 'An overlay of this kind already exists on the timeline. Pressing it opens it in the Edit tab to change fields, style and timing.', ['Click the card.']),
  'elements web kind add': e('Add overlay', 'Put this form on the video.', 'Adds it to the video as an overlay and opens it in Edit.', ['Click the card.']),
  'elements web kind color': e('Colour', 'Choose the colour of the designs.', 'Changes the colour of the design previews and of the design you add next. The rainbow circle keeps your own colours.', ['Press a colour circle.']),
  'elements web kind design': e('Design', 'Add this ready-made design.', 'Adds the form with this design. It stays fully editable afterwards in Edit.', ['Pick a colour.', 'Click a design.']),
};

export const CLIPS: Record<string, string> = {
};
