export const NOT_EDITABLE_MESSAGE: string
export function loadImage(src: string, opts?: { message?: string }): Promise<HTMLImageElement>
export function toBitmap<T extends CanvasImageSource>(img: T): Promise<T | ImageBitmap>
export function releaseBitmap(b: unknown): void
export function createImageCache(load?: (src: string) => Promise<HTMLImageElement>, limit?: number): { get(src: string): Promise<HTMLImageElement>; clear(): void; readonly size: number }
export function naturalSize(img: CanvasImageSource): { w: number; h: number }
