export interface PhotoEditorResult {
  /** The exported picture (format/quality/scale from the Export tab; PNG at 100% by default). */
  blob: Blob;
  /** MIME type of `blob`, e.g. "image/png". */
  type: string;
  width: number;
  height: number;
  /** The editable project (layers, effect stacks, masks, embedded images) as a JSON string. */
  projectJson: string;
}

export interface PhotoEditorOptions {
  imageUrl?: string;
  imageBlob?: Blob;
  title?: string;
  onDone?: (result: PhotoEditorResult) => void;
  onCancel?: () => void;
}

export interface PhotoEditorHandle {
  /** Remove the overlay without calling onDone/onCancel. */
  close(): void;
  /** Internals for debugging and tests. */
  editor?: unknown;
  ui?: unknown;
}

export function openPhotoEditor(opts?: PhotoEditorOptions): PhotoEditorHandle;
