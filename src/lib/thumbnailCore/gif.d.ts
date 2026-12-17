export const GIF_W: number
export const GIF_H: number
export const GIF_MAX_BYTES: number
export const GIF_SECONDS: number
export const GIF_FPS: number
export function _setGifWorker(client: unknown): void
export function encodeGif(frames: Uint8ClampedArray[], width: number, height: number, fps?: number, opts?: { maxBytes?: number; signal?: AbortSignal; colors?: number }): Promise<Blob>
