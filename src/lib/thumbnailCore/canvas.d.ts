export type Surface = HTMLCanvasElement | OffscreenCanvas
export function hasOffscreenCanvas(): boolean
export function hasDom(): boolean
export function makeCanvas(width: number, height: number, opts?: { offscreen?: boolean }): Surface
export function get2d(canvas: Surface, options?: CanvasRenderingContext2DSettings): CanvasRenderingContext2D
export function canvasToBlob(canvas: Surface, type?: string, quality?: number): Promise<Blob | null>
export function canvasToBlobOrThrow(canvas: Surface, type?: string, quality?: number, message?: string): Promise<Blob>
