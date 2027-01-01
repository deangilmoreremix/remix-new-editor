export const SEEK_TIMEOUT_MS: number
export function abortError(): Error
export function openVideo(src: string, opts?: { signal?: AbortSignal; timeoutMs?: number }): Promise<HTMLVideoElement>
export function attachHidden<T extends HTMLVideoElement>(v: T): T
export function release(v: HTMLVideoElement): void
export function seekTo(v: HTMLVideoElement, t: number, opts?: { signal?: AbortSignal; timeoutMs?: number }): Promise<void>
export function drawCover(ctx: CanvasRenderingContext2D, img: CanvasImageSource, x: number, y: number, w: number, h: number, alignTop?: boolean, focal?: { x: number; y: number } | null): void
export function grabFrames(src: string, times: number[], opts?: { width?: number; height?: number; signal?: AbortSignal }): Promise<(HTMLCanvasElement | OffscreenCanvas)[]>
export function videoFrame(src: string, at?: number): Promise<HTMLVideoElement>
