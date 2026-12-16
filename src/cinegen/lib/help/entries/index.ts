// [remix] Per-area help entries, merged into HELP / HELP_CLIPS by help-content.ts.
import type { HelpEntry } from '../help-content';
import { ENTRIES as analyticsE, CLIPS as analyticsC } from './analytics';
import { ENTRIES as publishE, CLIPS as publishC } from './publish';
import { ENTRIES as leadsE, CLIPS as leadsC } from './leads';
import { ENTRIES as alertsE, CLIPS as alertsC } from './alerts';
import { ENTRIES as llmE, CLIPS as llmC } from './llm';
import { ENTRIES as directorE, CLIPS as directorC } from './director';
import { ENTRIES as elementsE, CLIPS as elementsC } from './elements';
import { ENTRIES as exportE, CLIPS as exportC } from './export';
import { ENTRIES as createE, CLIPS as createC } from './create';
import { ENTRIES as editE, CLIPS as editC } from './edit';
import { ENTRIES as settingsE, CLIPS as settingsC } from './settings';
import { ENTRIES as homeE, CLIPS as homeC } from './home';
import { ENTRIES as workspaceE, CLIPS as workspaceC } from './workspace';

export const AREA_ENTRIES: Record<string, HelpEntry> = Object.assign({}, analyticsE, publishE, leadsE, alertsE, llmE, directorE, elementsE, exportE, createE, editE, settingsE, homeE, workspaceE);
export const AREA_CLIPS: Record<string, string> = Object.assign({}, analyticsC, publishC, leadsC, alertsC, llmC, directorC, elementsC, exportC, createC, editC, settingsC, homeC, workspaceC);
