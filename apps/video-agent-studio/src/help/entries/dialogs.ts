import type { HelpEntries } from '../types';

/** External agents (MCP), design style, product dialogs and shared dialog buttons. */
export const DIALOG_HELP: HelpEntries = {
  'connect$': { what: 'Registers SmartChat with the outside agent you picked so it can edit your project.', how: 'Click it, then copy the shown command or config into that agent.' },
  'copy config': { what: 'Copies the connection settings for your outside agent.', how: 'Click it and paste into the agent\u2019s MCP settings. Keep the token private.' },
  'cancel$': { what: 'Closes this dialog without saving.', how: 'Click it, or press Escape.' },
  'apply to project': { what: 'Applies this design style to the current project.', how: 'Pick a style, then click it. New titles, captions and graphics follow the style.' },
  'clear style': { what: 'Removes the design style from this project.', how: 'Click it. Existing clips are not changed.' },
  'save as my style': { what: 'Saves the style you edited so you can reuse it in other projects.', how: 'Click it, name the style and confirm.' },
  'import recipe': { what: 'Loads a design style that was shared as a recipe file.', how: 'Click it and choose the recipe file.' },
  'export recipe': { what: 'Saves this style as a file you can share or back up.', how: 'Click it and choose where to save.' },
  'pick a font from the list': { what: 'Opens the list of fonts you can use for this style.', how: 'Click it and choose a font. You can also type a font name in the box next to it.' },
  'describe color, captions': { what: 'Describes the look in words so the agent can follow it.', how: 'Write the colours, captions, pacing and transitions you want, then apply the style.' },
  'e.g. inter': { what: 'The font name used for titles and captions.', how: 'Type the name of an installed font, or pick one from the list.' },
  'add photos': { what: 'Adds photos of this product.', how: 'Click it and choose images. The agent uses them in product videos.' },
  'add point': { what: 'Adds one selling point to this product.', how: 'Type the point and press Add point.' },
  'paste one point per line': { what: 'A box for adding several selling points at once.', how: 'Paste one point per line, then press Add lines.' },
  'add lines': { what: 'Adds each line you pasted as a selling point.', how: 'Click it after pasting.' },
  'save product': { what: 'Saves this product in your local library.', how: 'Click it. The product then appears in the Product library.' },
};
