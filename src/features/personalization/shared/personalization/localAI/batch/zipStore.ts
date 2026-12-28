/**
 * A small streaming ZIP writer (stored, not compressed: MP4 is already compressed). Each file is read as a stream and written straight to
 * the sink, so memory stays at one chunk plus the list of entries, whatever the total size. With a File System Access sink the archive goes
 * to disk as it is made; without one the chunks are collected into a Blob (the browser may keep those on disk).
 *
 * Limits are stated, not hidden: no ZIP64, so a single file or the whole archive above 4 GB, or more than 65,535 files, is refused.
 */
export interface ZipSink { write(chunk: Uint8Array): Promise<void>; close(): Promise<void> }
export interface ZipFile { name: string; blob: Blob; date?: Date }

const CRC_TABLE = (() => {
  const t = new Uint32Array(256)
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0 }
  return t
})()
export function crc32Update(crc: number, data: Uint8Array): number {
  let c = ~crc >>> 0
  for (let i = 0; i < data.length; i++) c = CRC_TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8)
  return ~c >>> 0
}

const MAX32 = 0xffffffff
const dosTime = (d: Date) => ((d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1)) & 0xffff
const dosDate = (d: Date) => ((Math.max(0, d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()) & 0xffff

/** Unique, safe names inside the archive: no folders, no `..`, no duplicates. */
export function zipNames(names: string[]): string[] {
  const used = new Set<string>()
  return names.map((n) => {
    // eslint-disable-next-line no-control-regex
    const clean = n.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '_').replace(/^\.+/, '_').slice(0, 120) || 'file'
    let out = clean, i = 2
    while (used.has(out.toLowerCase())) { const dot = clean.lastIndexOf('.'); out = dot > 0 ? `${clean.slice(0, dot)}-${i}${clean.slice(dot)}` : `${clean}-${i}`; i++ }
    used.add(out.toLowerCase())
    return out
  })
}

export async function writeZip(files: ZipFile[], sink: ZipSink, onProgress?: (done: number, total: number) => void): Promise<{ bytes: number; files: number }> {
  if (files.length > 65535) throw new Error('A ZIP holds at most 65,535 files. Download in parts.')
  const enc = new TextEncoder()
  const names = zipNames(files.map((f) => f.name))
  const central: Uint8Array[] = []
  let offset = 0
  const emit = async (b: Uint8Array) => { await sink.write(b); offset += b.length; if (offset > MAX32) throw new Error('The archive would be larger than 4 GB. Download in parts.') }
  for (let i = 0; i < files.length; i++) {
    const f = files[i]
    if (f.blob.size > MAX32) throw new Error(`“${f.name}” is larger than 4 GB.`)
    const nameBytes = enc.encode(names[i])
    const d = f.date ?? new Date()
    const headerOffset = offset
    const lh = new DataView(new ArrayBuffer(30))
    lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0808, true) // data descriptor + UTF-8 names
    lh.setUint16(8, 0, true); lh.setUint16(10, dosTime(d), true); lh.setUint16(12, dosDate(d), true)
    lh.setUint32(14, 0, true); lh.setUint32(18, 0, true); lh.setUint32(22, 0, true)
    lh.setUint16(26, nameBytes.length, true); lh.setUint16(28, 0, true)
    await emit(new Uint8Array(lh.buffer)); await emit(nameBytes)
    let crc = 0, size = 0
    const reader = f.blob.stream().getReader()
    for (;;) {
      const { value, done } = await reader.read()
      if (done) break
      crc = crc32Update(crc, value); size += value.length
      await emit(value)
    }
    const dd = new DataView(new ArrayBuffer(16))
    dd.setUint32(0, 0x08074b50, true); dd.setUint32(4, crc, true); dd.setUint32(8, size, true); dd.setUint32(12, size, true)
    await emit(new Uint8Array(dd.buffer))
    const ch = new DataView(new ArrayBuffer(46))
    ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0808, true); ch.setUint16(10, 0, true)
    ch.setUint16(12, dosTime(d), true); ch.setUint16(14, dosDate(d), true)
    ch.setUint32(16, crc, true); ch.setUint32(20, size, true); ch.setUint32(24, size, true)
    ch.setUint16(28, nameBytes.length, true); ch.setUint16(30, 0, true); ch.setUint16(32, 0, true); ch.setUint16(34, 0, true); ch.setUint16(36, 0, true)
    ch.setUint32(38, 0, true); ch.setUint32(42, headerOffset, true)
    central.push(new Uint8Array(ch.buffer), nameBytes)
    onProgress?.(i + 1, files.length)
  }
  const cdStart = offset
  for (const c of central) await emit(c)
  const cdSize = offset - cdStart
  const end = new DataView(new ArrayBuffer(22))
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true)
  end.setUint32(12, cdSize, true); end.setUint32(16, cdStart, true)
  await emit(new Uint8Array(end.buffer))
  await sink.close()
  return { bytes: offset, files: files.length }
}

/** Collects the archive in a Blob (used when the browser cannot stream to a file). */
export function blobSink(): ZipSink & { blob(): Blob } {
  const parts: BlobPart[] = []
  return { async write(c) { parts.push(c.slice()) }, async close() { /* nothing to flush */ }, blob: () => new Blob(parts, { type: 'application/zip' }) }
}

/** Streams to a file the person picked (Chromium File System Access). */
export function fileHandleSink(w: { write(c: Uint8Array): Promise<void>; close(): Promise<void> }): ZipSink {
  return { write: (c) => w.write(c), close: () => w.close() }
}
