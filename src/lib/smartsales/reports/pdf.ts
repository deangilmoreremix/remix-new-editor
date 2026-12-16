/**
 * Dependency-free minimal PDF writer: text pages in the built-in Helvetica fonts plus simple filled bars.
 * Produces a valid PDF 1.4 file (header, objects, xref table, trailer). Text streams are left uncompressed so the
 * scores in the report are directly present in the file.
 */
export interface PdfSection { heading?: string; lines?: string[]; bars?: Array<{ label: string; value: number; max?: number; note?: string }> }
export interface PdfDoc { title: string; subtitle?: string; sections: PdfSection[]; footer?: string }

const W = 612, H = 792, M = 54;
const SMART: Record<string, string> = { '‘': "'", '’': "'", '“': '"', '”': '"', '–': '-', '—': '-', '…': '...', ' ': ' ', '•': '-', '✓': 'v' };

/** Reduce to printable ASCII so every character is exactly one byte and offsets stay exact. */
export function pdfSafe(text: string): string {
  // eslint-disable-next-line no-irregular-whitespace
  return String(text).replace(/[‘’“”–—… •✓]/g, (c) => SMART[c]).replace(/[^\x20-\x7e]/g, '?');
}
const esc = (t: string) => pdfSafe(t).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');

function wrap(text: string, size: number, width: number): string[] {
  const max = Math.floor(width / (size * 0.5));
  const out: string[] = [];
  for (const para of pdfSafe(text).split('\n')) {
    let line = '';
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word;
      if (next.length > max && line) { out.push(line); line = word; } else line = next;
    }
    out.push(line);
  }
  return out;
}
const num = (n: number) => (Math.round(n * 100) / 100).toString();

export function buildPdf(doc: PdfDoc): Uint8Array {
  const pages: string[][] = [[]];
  let y = H - M;
  const cur = () => pages[pages.length - 1];
  const need = (h: number) => { if (y - h < M + 20) { pages.push([]); y = H - M; } };
  const text = (s: string, size: number, bold = false, x = M, gray = 0) => {
    need(size + 4);
    cur().push(`BT /${bold ? 'F2' : 'F1'} ${size} Tf ${gray} g ${x} ${num(y - size)} Td (${esc(s)}) Tj ET`);
    y -= size + 4;
  };
  text(doc.title, 20, true);
  if (doc.subtitle) wrap(doc.subtitle, 10, W - 2 * M).forEach((l) => text(l, 10, false, M, 0.35));
  y -= 8;
  for (const sec of doc.sections) {
    if (sec.heading) { y -= 6; need(30); text(sec.heading, 13, true); }
    for (const l of sec.lines || []) wrap(l, 10, W - 2 * M).forEach((x) => text(x, 10));
    for (const b of sec.bars || []) {
      need(22);
      const max = b.max ?? 100;
      const frac = Math.max(0, Math.min(1, b.value / max));
      const label = `${b.label}: ${Math.round(b.value)}${b.max && b.max !== 100 ? `/${b.max}` : '/100'}${b.note ? ` (${b.note})` : ''}`;
      text(label, 10);
      cur().push(`0.88 g ${M} ${num(y - 2)} 300 6 re f 0.18 0.55 0.9 rg ${M} ${num(y - 2)} ${num(300 * frac)} 6 re f 0 g`);
      y -= 8;
    }
    y -= 4;
  }
  const footer = pdfSafe(doc.footer || 'Generated locally by SmartSales AI.');
  const objs: string[] = [];
  // 1 catalog, 2 pages, 3 font regular, 4 font bold, then (page, content) pairs
  const pageObjIds = pages.map((_, i) => 5 + i * 2);
  objs[1] = '<< /Type /Catalog /Pages 2 0 R >>';
  objs[2] = `<< /Type /Pages /Kids [${pageObjIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pages.length} >>`;
  objs[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>';
  objs[4] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>';
  pages.forEach((ops, i) => {
    const body = [...ops, `BT /F1 8 Tf 0.4 g ${M} 30 Td (${esc(footer)}  -  Page ${i + 1} of ${pages.length}) Tj ET`].join('\n');
    objs[5 + i * 2] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${6 + i * 2} 0 R >>`;
    objs[6 + i * 2] = `<< /Length ${body.length} >>\nstream\n${body}\nendstream`;
  });
  let out = '%PDF-1.4\n%âãÏÓ\n';
  const offsets: number[] = [];
  for (let id = 1; id < objs.length; id++) {
    offsets[id] = out.length;
    out += `${id} 0 obj\n${objs[id]}\nendobj\n`;
  }
  const xref = out.length;
  out += `xref\n0 ${objs.length}\n0000000000 65535 f \n`;
  for (let id = 1; id < objs.length; id++) out += `${String(offsets[id]).padStart(10, '0')} 00000 n \n`;
  out += `trailer\n<< /Size ${objs.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  const bytes = new Uint8Array(out.length);
  for (let i = 0; i < out.length; i++) bytes[i] = out.charCodeAt(i) & 0xff;
  return bytes;
}
