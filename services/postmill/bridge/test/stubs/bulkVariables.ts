// The dialog only needs the variable list from the doc; the real upstream implementation is covered by upstream's own specs.
export type BulkVariableKind = 'text' | 'image' | 'color';
export interface BulkVariable { name: string; kind: BulkVariableKind }
export interface BulkAssignmentTarget { id: string; elementId: string; label: string; kind: BulkVariableKind; thumbnailUrl?: string; gradientStopIndex?: number }
export const collectBulkVariables = (doc: { vars?: BulkVariable[] }): BulkVariable[] => doc.vars ?? [];
export const collectBulkAssignmentTargets = (): BulkAssignmentTarget[] => [];
export const applyBulkAssignments = <T,>(doc: T): T => doc;
