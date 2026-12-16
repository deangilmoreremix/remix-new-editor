export type ExportPreset = 'draft' | 'standard' | 'high';
export type ExportStatus = 'queued' | 'rendering' | 'complete' | 'failed' | 'cancelled';

export interface ExportJob {
  id: string;
  status: ExportStatus;
  progress: number;
  preset: ExportPreset;
  fps: number;
  outputUrl?: string;
  fileSize?: number;
  /** [remix] OpenChatCut export QA (browser analysis of the rendered file) */
  qa?: import('../../openchatcut/export/quality').ExportQaReport;
  qaStatus?: string;
  videoBitrateBps?: number;
  /** [remix] export notes, e.g. volume boosts above 100% are exported at 100% */
  warnings?: string[];
  error?: string;
  /** [remix] which path made the file: the full render, or the fast audio-only path that copies the original picture */
  pathUsed?: 'full-render' | 'fast-audio';
  resolution?: string;
  /** [remix] REN-012..017: the stages of the full render (tokens, timing, layers, captions, mix, encode, mux) */
  plan?: Array<{ id: string; label: string; status: 'pending' | 'running' | 'done' | 'skipped'; detail: string }>;
  /** [remix] one video per contact: finished / total, the contact being rendered, and per-contact failures */
  done?: number;
  total?: number;
  label?: string;
  failures?: string[];
  createdAt: string;
  completedAt?: string;
}
