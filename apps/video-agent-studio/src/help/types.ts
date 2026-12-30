/** One help entry: what a control does and how to use it. Shown by the global help tooltip. */
export interface HelpEntry {
  /** What the control does, in one or two sentences. */
  readonly what: string;
  /** How to use it, in one or two sentences. */
  readonly how: string;
}
/** Keys are lower-case label prefixes (see normalizeLabel in helpTooltip.ts). The longest matching prefix wins. */
export type HelpEntries = Readonly<Record<string, HelpEntry>>;
