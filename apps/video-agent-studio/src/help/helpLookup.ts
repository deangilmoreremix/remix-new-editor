import type { HelpEntries, HelpEntry } from './types';
import { CHAT_HELP } from './entries/chat';
import { MEDIA_HELP } from './entries/media';
import { PROJECT_HELP, TOPBAR_HELP } from './entries/projects';
import { TIMELINE_HELP } from './entries/timeline';
import { INSPECTOR_TABS_HELP, PROPERTIES_HELP } from './entries/properties';
import { APP_HELP } from './entries/app';
import { DIALOG_HELP } from './entries/dialogs';
import { LIBRARY_HELP } from './entries/library';
import { NEW_FEATURES_HELP } from './entries/newFeatures';
import { HELP_PATTERNS, SETTINGS_HELP } from './entries/settings';

export const HELP_SOURCES: readonly HelpEntries[] = [PROJECT_HELP, TOPBAR_HELP, CHAT_HELP, MEDIA_HELP, TIMELINE_HELP, PROPERTIES_HELP, INSPECTOR_TABS_HELP, APP_HELP, SETTINGS_HELP, DIALOG_HELP, LIBRARY_HELP, NEW_FEATURES_HELP];

export interface HelpMatch { readonly key: string; readonly entry: HelpEntry }

/** Lower-case, collapse whitespace and map the full-width colon, so one key matches every spelling of a label. */
export function normalizeLabel(raw: string): string {
  return raw.replace(/\uFF1A/g, ':').replace(/\s+/g, ' ').trim().toLowerCase();
}

const ALL: readonly [string, HelpEntry][] = HELP_SOURCES
  .flatMap((source) => Object.entries(source))
  .sort((a, b) => b[0].length - a[0].length);

/**
 * Finds the help for a control label. A key ending in `$` must equal the label; any other key matches the start of
 * the label. The longest matching key wins, so a specific entry beats a general one.
 */
export function lookupHelp(label: string): HelpMatch | null {
  const text = normalizeLabel(label);
  if (!text) return null;
  for (const [key, entry] of ALL) {
    const exact = key.endsWith('$');
    const body = exact ? key.slice(0, -1) : key;
    if (exact ? text === body : text.startsWith(body)) return { key, entry };
  }
  for (const rule of HELP_PATTERNS) if (rule.test(text)) return { key: `pattern:${rule.name}`, entry: rule.entry };
  return null;
}

/** The part of a label to show as the tooltip heading: before any shortcut or explanation. */
export function helpHeading(label: string): string {
  const text = label.replace(/\uFF1A/g, ':').replace(/\s+/g, ' ').trim();
  const cut = text.search(/\s\(|:\s/);
  return (cut > 0 ? text.slice(0, cut) : text).slice(0, 48);
}
