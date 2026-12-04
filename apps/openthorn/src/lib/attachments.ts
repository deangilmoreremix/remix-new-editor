// Files attached in the prompt box.
//
// - Text and code files are read as text and added to the end of the prompt.
// - PDFs have their text extracted in the browser (pdf.js, loaded only when a PDF is attached).
// - Zips are opened in the browser and their text/code files are added like separate text files.
// - Images are shrunk and sent to the model as images, but only to models that can read them.
//
// Everything is read in the browser: nothing is uploaded anywhere except as part of the prompt.

export interface AttachedImage {
  name: string
  mediaType: string
  /** base64 data, without a `data:` prefix. */
  base64: string
}

export interface AttachedText {
  name: string
  text: string
}

/** One file the user picked, after it was read. */
export interface PreparedFile {
  /** The file name the user sees on the chip. */
  name: string
  kind: 'text' | 'pdf' | 'zip' | 'image'
  texts: AttachedText[]
  images: AttachedImage[]
  /** Bytes this file adds to the prompt (text length or base64 length), for the totals. */
  cost: number
  /** Something the user should know, e.g. "3 files in the zip were skipped". */
  note?: string
}

export type PrepareResult = { ok: true; file: PreparedFile } | { ok: false; reason: string }

/** Sent with the prompt when files were attached. */
export interface PromptAttachments {
  images: AttachedImage[]
  /** What the chat should show: the typed prompt plus the names of the attached files. */
  displayPrompt: string
}

export const ACCEPT = '.txt,.md,.csv,.json,.js,.ts,.jsx,.tsx,.py,.html,.css,.pdf,.zip,.png,.jpg,.jpeg,.gif,.webp'

export const LIMITS = {
  /** One text/code file, or one file inside a zip. */
  textFileBytes: 100 * 1024,
  /** All attached text together (typed files, PDF text and zip contents). */
  textTotalChars: 250 * 1024,
  pdfBytes: 10 * 1024 * 1024,
  pdfPages: 30,
  zipBytes: 10 * 1024 * 1024,
  zipEntries: 40,
  imageCount: 4,
  /** Longest side of an image after it is shrunk. */
  imageEdge: 1600,
  /** All attached images together, as base64. */
  imageTotalChars: 3 * 1024 * 1024,
} as const

const TEXT_FILE = /\.(txt|md|csv|json|js|ts|jsx|tsx|py|html|css)$/i
const PDF_FILE = /\.pdf$/i
const ZIP_FILE = /\.zip$/i
const IMAGE_FILE = /\.(png|jpe?g|gif|webp)$/i

export const kindOf = (name: string): PreparedFile['kind'] | null => {
  if (TEXT_FILE.test(name)) return 'text'
  if (PDF_FILE.test(name)) return 'pdf'
  if (ZIP_FILE.test(name)) return 'zip'
  if (IMAGE_FILE.test(name)) return 'image'
  return null
}

/**
 * Whether the model can be sent images. Conservative: only providers whose current models all read
 * images (OpenAI, Anthropic, Google), plus DeepSeek's vision model. Anything else is refused so a
 * text-only model never gets an image block it would reject.
 */
export function modelReadsImages(model: { provider_id: string; model_id: string } | null | undefined): boolean {
  if (!model) return false
  if (model.provider_id === 'openai' || model.provider_id === 'anthropic' || model.provider_id === 'google') return true
  if (model.provider_id === 'deepseek') return /vision/i.test(model.model_id)
  return false
}

/** Size an image down so its longest side is at most `max`, keeping the shape. */
export function fitWithin(width: number, height: number, max: number): { width: number; height: number } {
  const longest = Math.max(width, height)
  if (longest <= max) return { width, height }
  const scale = max / longest
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) }
}

const kb = (bytes: number) => `${Math.round(bytes / 1024)} KB`

async function readImage(file: File): Promise<PrepareResult> {
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file)
  } catch {
    return { ok: false, reason: `${file.name} could not be read as a picture` }
  }
  const { width, height } = fitWithin(bitmap.width, bitmap.height, LIMITS.imageEdge)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) return { ok: false, reason: `${file.name} could not be read as a picture` }
  // JPEG has no transparency: paint white first so transparent PNGs do not turn black.
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, width, height)
  ctx.drawImage(bitmap, 0, 0, width, height)
  bitmap.close?.()
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85))
  if (!blob) return { ok: false, reason: `${file.name} could not be read as a picture` }
  const base64 = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '')
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })
  return {
    ok: true,
    file: { name: file.name, kind: 'image', texts: [], images: [{ name: file.name, mediaType: 'image/jpeg', base64 }], cost: base64.length },
  }
}

async function readPdf(file: File): Promise<PrepareResult> {
  if (file.size > LIMITS.pdfBytes) return { ok: false, reason: `${file.name} is over ${kb(LIMITS.pdfBytes)}` }
  try {
    const [pdfjs, workerUrl] = await Promise.all([
      import('pdfjs-dist'),
      import('pdfjs-dist/build/pdf.worker.min.mjs?url').then((m) => m.default as string),
    ])
    pdfjs.GlobalWorkerOptions.workerSrc = workerUrl
    const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) })
    const parts: string[] = []
    let pageCount = 0
    try {
      const doc = await task.promise
      pageCount = doc.numPages
      for (let i = 1; i <= Math.min(pageCount, LIMITS.pdfPages); i++) {
        const page = await doc.getPage(i)
        const content = await page.getTextContent()
        parts.push(content.items.map((item) => ('str' in item ? item.str : '')).join(' ').replace(/\s+/g, ' ').trim())
      }
    } finally {
      await task.destroy()
    }
    const pages = Math.min(pageCount, LIMITS.pdfPages)
    let text = parts.filter(Boolean).join('\n\n')
    if (!text) return { ok: false, reason: `${file.name} has no selectable text (a scanned PDF?)` }
    const notes: string[] = []
    if (pageCount > pages) notes.push(`only the first ${pages} of ${pageCount} pages were read`)
    if (text.length > LIMITS.textTotalChars) {
      text = text.slice(0, LIMITS.textTotalChars)
      notes.push('the text was cut to fit')
    }
    return {
      ok: true,
      file: { name: file.name, kind: 'pdf', texts: [{ name: file.name, text }], images: [], cost: text.length, note: notes.length ? `${file.name}: ${notes.join(', ')}` : undefined },
    }
  } catch {
    return { ok: false, reason: `${file.name} could not be read as a PDF` }
  }
}

async function readZip(file: File): Promise<PrepareResult> {
  if (file.size > LIMITS.zipBytes) return { ok: false, reason: `${file.name} is over ${kb(LIMITS.zipBytes)}` }
  try {
    const { default: JSZip } = await import('jszip')
    const zip = await JSZip.loadAsync(await file.arrayBuffer())
    const texts: AttachedText[] = []
    let skipped = 0
    let chars = 0
    for (const entry of Object.values(zip.files)) {
      if (entry.dir) continue
      const path = entry.name
      // Skip macOS metadata, hidden files and dependency folders.
      if (/(^|\/)(__MACOSX|node_modules|\.git)\//.test(path) || /(^|\/)\.[^/]+$/.test(path)) continue
      if (!TEXT_FILE.test(path) || texts.length >= LIMITS.zipEntries) { skipped++; continue }
      const text = await entry.async('string')
      if (text.length > LIMITS.textFileBytes || chars + text.length > LIMITS.textTotalChars) { skipped++; continue }
      chars += text.length
      texts.push({ name: `${file.name}/${path}`, text })
    }
    if (texts.length === 0) return { ok: false, reason: `${file.name} has no text or code files I can read` }
    return {
      ok: true,
      file: {
        name: file.name,
        kind: 'zip',
        texts,
        images: [],
        cost: chars,
        note: skipped > 0 ? `${file.name}: ${skipped} file${skipped > 1 ? 's' : ''} skipped (not text, too large, or over the total)` : undefined,
      },
    }
  } catch {
    return { ok: false, reason: `${file.name} could not be opened as a zip` }
  }
}

/** Read one picked file. Never throws: a file that cannot be used comes back with the reason. */
export async function prepareFile(file: File): Promise<PrepareResult> {
  const kind = kindOf(file.name)
  if (!kind) return { ok: false, reason: `${file.name} is not a type I can send (text, code, PDF, zip or a picture)` }
  if (kind === 'text') {
    if (file.size > LIMITS.textFileBytes) return { ok: false, reason: `${file.name} is over ${kb(LIMITS.textFileBytes)}` }
    try {
      const text = await file.text()
      return { ok: true, file: { name: file.name, kind, texts: [{ name: file.name, text }], images: [], cost: text.length } }
    } catch {
      return { ok: false, reason: `${file.name} could not be read` }
    }
  }
  if (kind === 'pdf') return readPdf(file)
  if (kind === 'zip') return readZip(file)
  return readImage(file)
}

/** Whether `next` still fits next to the files already attached. Returns the reason when it does not. */
export function fitsTotals(existing: PreparedFile[], next: PreparedFile): string | null {
  const textChars = (list: PreparedFile[]) => list.reduce((n, f) => n + f.texts.reduce((m, t) => m + t.text.length, 0), 0)
  const images = (list: PreparedFile[]) => list.flatMap((f) => f.images)
  if (textChars(existing) + textChars([next]) > LIMITS.textTotalChars) {
    return `${next.name} would take the attached text over ${kb(LIMITS.textTotalChars)}`
  }
  if (images(existing).length + next.images.length > LIMITS.imageCount) {
    return `${next.name}: at most ${LIMITS.imageCount} pictures can be attached`
  }
  if (images(existing).concat(images([next])).reduce((n, i) => n + i.base64.length, 0) > LIMITS.imageTotalChars) {
    return `${next.name} would take the attached pictures over ${kb(LIMITS.imageTotalChars)}`
  }
  return null
}

/** Put the attached files into the prompt: text is appended, pictures are named (and sent as images). */
export function composeWithAttachments(prompt: string, files: PreparedFile[]): { prompt: string; attachments?: PromptAttachments } {
  if (files.length === 0) return { prompt }
  const texts = files.flatMap((f) => f.texts)
  const images = files.flatMap((f) => f.images)
  let full = prompt
  if (texts.length > 0) {
    full += `\n\nAttached files:\n${texts.map((t) => `--- ${t.name} ---\n${t.text}`).join('\n\n')}`
  }
  if (images.length > 0) {
    full += `\n\nAttached pictures (shown to you as images): ${images.map((i) => i.name).join(', ')}`
  }
  return { prompt: full, attachments: { images, displayPrompt: `${prompt}\n\nAttached: ${files.map((f) => f.name).join(', ')}` } }
}
