/** Pure helpers for transcripts and audio: SRT/VTT text, WAV encoding, sentence chunking. No browser APIs needed. */

export interface Segment { start: number; end: number; text: string }

const pad = (n: number, w = 2) => String(Math.floor(n)).padStart(w, '0');
export function timecode(sec: number, sep: ',' | '.'): string {
  const ms = Math.max(0, Math.round(sec * 1000));
  return `${pad(ms / 3_600_000)}:${pad((ms / 60_000) % 60)}:${pad((ms / 1000) % 60)}${sep}${pad(ms % 1000, 3)}`;
}

const usable = (segs: Segment[]) => segs.map((s) => ({ ...s, text: s.text.replace(/\s+/g, ' ').trim() })).filter((s) => s.text && Number.isFinite(s.start) && Number.isFinite(s.end));
/** Cues must not overlap and must have a length: SRT players drop zero-length cues. */
function fix(segs: Segment[]): Segment[] {
  const out: Segment[] = [];
  for (const s of usable(segs)) {
    const prevEnd = out.length ? out[out.length - 1].end : 0;
    const start = Math.max(s.start, prevEnd);
    out.push({ start, end: Math.max(s.end, start + 0.2), text: s.text });
  }
  return out;
}

export function toSrt(segs: Segment[]): string {
  return fix(segs).map((s, i) => `${i + 1}\n${timecode(s.start, ',')} --> ${timecode(s.end, ',')}\n${s.text}\n`).join('\n');
}
export function toVtt(segs: Segment[]): string {
  return `WEBVTT\n\n${fix(segs).map((s) => `${timecode(s.start, '.')} --> ${timecode(s.end, '.')}\n${s.text.replace(/-->/g, '- >')}\n`).join('\n')}`;
}

/** Cues from the model's timed chunks; text with no times is spread by character count (approximate: flagged by the caller). */
export function segmentsFromChunks(chunks: { text: string; timestamp: [number | null, number | null] }[], durationSec: number): Segment[] {
  const out: Segment[] = [];
  chunks.forEach((c, i) => {
    const start = c.timestamp?.[0] ?? (out.length ? out[out.length - 1].end : 0);
    const next = chunks[i + 1]?.timestamp?.[0];
    const end = c.timestamp?.[1] ?? next ?? Math.min(durationSec, start + 3);
    out.push({ start, end, text: c.text });
  });
  return fix(out);
}

export function splitSentences(text: string, maxChars = 220): string[] {
  const raw = (String(text || '').replace(/\s+/g, ' ').match(/[^.!?;:]+[.!?;:]*\s*/g) || []).map((s) => s.trim()).filter(Boolean);
  const out: string[] = [];
  for (const s of raw) {
    if (s.length <= maxChars) { out.push(s); continue; }
    for (let i = 0; i < s.length; i += maxChars) out.push(s.slice(i, i + maxChars));
  }
  return out;
}

export function segmentsFromText(text: string, durationSec: number): Segment[] {
  const parts = splitSentences(text, 80);
  const total = parts.reduce((a, p) => a + p.length, 0) || 1;
  let t = 0;
  return fix(parts.map((p) => { const d = (p.length / total) * durationSec; const seg = { start: t, end: t + d, text: p }; t += d; return seg; }));
}

/** 16-bit mono PCM WAV. */
export function encodeWav(samples: Float32Array, sampleRate: number): ArrayBuffer {
  const buf = new ArrayBuffer(44 + samples.length * 2);
  const v = new DataView(buf);
  const w = (o: number, s: string) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); v.setUint32(4, 36 + samples.length * 2, true); w(8, 'WAVE'); w(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, sampleRate, true); v.setUint32(28, sampleRate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  w(36, 'data'); v.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) { const x = Math.max(-1, Math.min(1, samples[i])); v.setInt16(44 + i * 2, x < 0 ? x * 0x8000 : x * 0x7fff, true); }
  return buf;
}

/** Joins audio pieces with a short pause between them. */
export function concatAudio(pieces: Float32Array[], sampleRate: number, gapSec = 0.15): Float32Array {
  const gap = Math.round(sampleRate * gapSec);
  const total = pieces.reduce((a, p) => a + p.length, 0) + gap * Math.max(0, pieces.length - 1);
  const out = new Float32Array(total);
  let o = 0;
  pieces.forEach((p, i) => { out.set(p, o); o += p.length + (i < pieces.length - 1 ? gap : 0); });
  return out;
}

/** Mixes channels to mono and resamples to 16 kHz (what Whisper reads). Linear interpolation: fine for speech. */
export function toMono16k(channels: Float32Array[], sampleRate: number): Float32Array {
  const len = channels[0]?.length || 0;
  const mono = new Float32Array(len);
  for (const ch of channels) for (let i = 0; i < len; i++) mono[i] += ch[i] / channels.length;
  if (sampleRate === 16000) return mono;
  const ratio = sampleRate / 16000;
  const out = new Float32Array(Math.floor(len / ratio));
  for (let i = 0; i < out.length; i++) {
    const p = i * ratio; const a = Math.floor(p); const f = p - a;
    out[i] = mono[a] * (1 - f) + (mono[Math.min(len - 1, a + 1)] * f);
  }
  return out;
}
