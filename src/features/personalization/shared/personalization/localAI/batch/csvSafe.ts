/**
 * Safe CSV reading and writing for the batch video panel.
 *
 * A CSV from a customer or a scrape is untrusted text. This parser:
 *  - never evaluates anything, and never throws on odd input: a problem comes back as a plain message;
 *  - has hard limits (file size, rows, columns, cell length) so a huge or hostile file cannot freeze the page;
 *  - handles a byte-order mark, CRLF / LF / CR line ends, quoted cells with commas, doubled quotes and line breaks inside quotes,
 *    and picks a comma, semicolon or tab as the separator from the header line;
 *  - removes control characters and the invisible direction overrides used to disguise text;
 *  - flags cells that start with = + - @ (spreadsheet formulas): the cell is kept as the text it is, shown as text, and written back
 *    out with a leading apostrophe so Excel and Sheets never run it (see `csvCell`).
 */

export const CSV_LIMITS = Object.freeze({
  maxBytes: 2 * 1024 * 1024,
  maxRows: 500,
  maxColumns: 60,
  maxCellChars: 500,
})

export interface CsvLimits { maxBytes: number; maxRows: number; maxColumns: number; maxCellChars: number }

export interface ParsedCsv {
  headers: string[]
  rows: string[][]
  delimiter: ',' | ';' | '\t'
  /** Problems that stop the file from being used (empty when fine). */
  errors: string[]
  /** Things worth telling the person, e.g. truncated cells or formula-like cells. */
  warnings: string[]
  /** `row:col` (0-based data row, column) of cells that start like a spreadsheet formula. */
  formulaCells: string[]
}

/** Control characters (except tab / line breaks handled by the parser), zero-width and direction-override characters. */
// eslint-disable-next-line no-control-regex, no-irregular-whitespace
const INVISIBLE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u200B-\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF]/g

export function cleanCell(value: string, maxChars: number = CSV_LIMITS.maxCellChars): { value: string; truncated: boolean } {
  let v = value.replace(INVISIBLE, '').replace(/\s+/g, ' ').trim()
  let truncated = false
  if (v.length > maxChars) { v = v.slice(0, maxChars).trim(); truncated = true }
  return { value: v, truncated }
}

/** True for a cell a spreadsheet would run as a formula. */
export const looksLikeFormula = (v: string): boolean => /^[=+\-@]/.test(v.trimStart()) && !/^[+-]?[\d\s().,-]+$/.test(v.trim())

/** One cell for a CSV that a person may open in a spreadsheet: quoted when needed and never starting like a formula. */
export function csvCell(value: unknown): string {
  let s = String(value ?? '').replace(INVISIBLE, '')
  if (/^[=+\-@\t\r]/.test(s) && !/^[+-]?[\d\s().,-]+$/.test(s.trim())) s = `'${s}`
  return /[",\r\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

export const toCsv = (rows: unknown[][]): string => rows.map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n'

function sniffDelimiter(firstLine: string): ',' | ';' | '\t' {
  let inQ = false
  const count = { ',': 0, ';': 0, '\t': 0 }
  for (const ch of firstLine) {
    if (ch === '"') inQ = !inQ
    else if (!inQ && (ch === ',' || ch === ';' || ch === '\t')) count[ch]++
  }
  if (count['\t'] > count[','] && count['\t'] >= count[';']) return '\t'
  if (count[';'] > count[',']) return ';'
  return ','
}

export function parseCsv(text: string, limits: Partial<CsvLimits> = {}): ParsedCsv {
  const lim = { ...CSV_LIMITS, ...limits }
  const out: ParsedCsv = { headers: [], rows: [], delimiter: ',', errors: [], warnings: [], formulaCells: [] }
  const raw = String(text ?? '')
  // UTF-16 length is a fine upper bound for the size check on pasted text; the file path checks the real byte size first.
  if (raw.length > lim.maxBytes) { out.errors.push(`The file is larger than ${(lim.maxBytes / 1048576).toFixed(0)} MB. Split it into smaller files.`); return out }
  const src = raw.replace(/^\uFEFF/, '')
  if (!src.trim()) { out.errors.push('The file is empty.'); return out }
  const firstLine = src.split(/\r\n|\n|\r/, 1)[0] ?? ''
  const delimiter = sniffDelimiter(firstLine)
  out.delimiter = delimiter

  const records: string[][] = []
  let row: string[] = []
  let cell = ''
  let inQuotes = false
  let truncatedCells = 0
  let overWideRows = 0
  const pushCell = () => {
    const c = cleanCell(cell, lim.maxCellChars)
    if (c.truncated) truncatedCells++
    row.push(c.value)
    cell = ''
  }
  const pushRow = () => {
    pushCell()
    if (row.length > lim.maxColumns) { overWideRows++; row = row.slice(0, lim.maxColumns) }
    if (row.some((c) => c !== '')) records.push(row)
    row = []
  }
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') { cell += '"'; i++ } else inQuotes = false
      } else cell += ch
    } else if (ch === '"' && cell === '') inQuotes = true
    else if (ch === delimiter) pushCell()
    else if (ch === '\r' || ch === '\n') { if (ch === '\r' && src[i + 1] === '\n') i++; pushRow() }
    else cell += ch
    if (records.length > lim.maxRows + 1) break
  }
  if (inQuotes) { out.errors.push('A quoted cell was never closed, so the rest of the file could not be read. Check for a stray quotation mark.'); return out }
  if (cell !== '' || row.length) pushRow()

  if (!records.length) { out.errors.push('No rows were found.'); return out }
  out.headers = records[0].map((h, i) => h || `Column ${i + 1}`)
  const dupe = out.headers.find((h, i) => out.headers.findIndex((x) => x.toLowerCase() === h.toLowerCase()) !== i)
  if (dupe) out.warnings.push(`Two columns are both called “${dupe}”. Only the first one is used when mapping by name.`)
  let data = records.slice(1)
  if (data.length > lim.maxRows) {
    out.errors.push(`The file has more than ${lim.maxRows} rows. Split it and run it in parts.`)
    data = data.slice(0, lim.maxRows)
  }
  if (!data.length) out.errors.push('The file has a header line but no recipients.')
  // Pad short rows so every row has a cell per header.
  out.rows = data.map((r) => { const padded = r.slice(0, out.headers.length); while (padded.length < out.headers.length) padded.push(''); return padded })
  out.rows.forEach((r, ri) => r.forEach((c, ci) => { if (c && looksLikeFormula(c)) out.formulaCells.push(`${ri}:${ci}`) }))
  if (truncatedCells) out.warnings.push(`${truncatedCells} cell${truncatedCells === 1 ? ' was' : 's were'} longer than ${lim.maxCellChars} characters and ${truncatedCells === 1 ? 'was' : 'were'} shortened.`)
  if (overWideRows) out.warnings.push(`Some rows had more than ${lim.maxColumns} columns; the extra columns were ignored.`)
  if (out.formulaCells.length) out.warnings.push(`${out.formulaCells.length} cell${out.formulaCells.length === 1 ? ' starts' : 's start'} with = + - or @. They are treated as plain text and never run; the downloaded manifest marks them with a leading apostrophe.`)
  return out
}

/** Read a File as text after checking its size first (so a huge file is never loaded). */
export async function readCsvFile(file: File, limits: Partial<CsvLimits> = {}): Promise<ParsedCsv> {
  const lim = { ...CSV_LIMITS, ...limits }
  if (file.size > lim.maxBytes) return { headers: [], rows: [], delimiter: ',', errors: [`“${file.name}” is ${(file.size / 1048576).toFixed(1)} MB; the limit is ${(lim.maxBytes / 1048576).toFixed(0)} MB.`], warnings: [], formulaCells: [] }
  return parseCsv(await file.text(), lim)
}
