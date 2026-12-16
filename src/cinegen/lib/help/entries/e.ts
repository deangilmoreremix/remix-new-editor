// [remix] Shared builder for the per-area help entries (same shape as the one in ../help-content.ts, kept here so the area files
// do not import help-content and create a cycle).
import type { HelpEntry } from '../help-content';

export const e = (name: string, summary: string, what: string, how: string[], shortcut?: string): HelpEntry => ({ name, summary, what, how, shortcut });
