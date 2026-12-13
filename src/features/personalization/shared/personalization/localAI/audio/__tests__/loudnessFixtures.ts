/** Deterministic test signals (no randomness from the platform) and a 16-bit WAV writer, shared by the loudness tests. */
export function lcg(seed: number) {
  let s = seed >>> 0
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296 * 2 - 1 }
}

/** Speech-like: noise and low harmonics shaped by a syllable-rate envelope with pauses. */
export function speechLike(sampleRate: number, seconds: number, peak: number, seed = 7): Float32Array {
  const n = Math.round(sampleRate * seconds), rnd = lcg(seed), out = new Float32Array(n)
  let lp = 0
  for (let i = 0; i < n; i++) {
    const t = i / sampleRate
    const syll = Math.max(0, Math.sin(2 * Math.PI * 3.2 * t)) ** 1.5
    const phrase = (t % 2.5) < 1.9 ? 1 : 0.0 // pauses
    lp += 0.2 * (rnd() - lp)
    const voice = Math.sin(2 * Math.PI * 140 * t) * 0.5 + Math.sin(2 * Math.PI * 280 * t) * 0.3 + Math.sin(2 * Math.PI * 2100 * t) * 0.1 + lp * 0.6
    out[i] = voice * syll * phrase
  }
  let m = 0
  for (const v of out) m = Math.max(m, Math.abs(v))
  for (let i = 0; i < n; i++) out[i] = (out[i] / m) * peak
  return out
}

export function sine(sampleRate: number, seconds: number, hz: number, amp: number): Float32Array {
  const n = Math.round(sampleRate * seconds), out = new Float32Array(n)
  for (let i = 0; i < n; i++) out[i] = amp * Math.sin(2 * Math.PI * hz * i / sampleRate)
  return out
}

/** Quantizes to 16 bits exactly as the WAV file stores it, so JS and ffmpeg see identical samples. */
export function quantize16(x: Float32Array): Float32Array {
  return x.map((v) => Math.max(-32768, Math.min(32767, Math.round(v * 32768))) / 32768)
}

export function wav16(channels: Float32Array[], sampleRate: number): Buffer {
  const n = channels[0].length, nc = channels.length
  const buf = Buffer.alloc(44 + n * nc * 2)
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * nc * 2, 4); buf.write('WAVEfmt ', 8)
  buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(nc, 22); buf.writeUInt32LE(sampleRate, 24)
  buf.writeUInt32LE(sampleRate * nc * 2, 28); buf.writeUInt16LE(nc * 2, 32); buf.writeUInt16LE(16, 34); buf.write('data', 36); buf.writeUInt32LE(n * nc * 2, 40)
  let o = 44
  for (let i = 0; i < n; i++) for (let c = 0; c < nc; c++) { buf.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(channels[c][i] * 32768))), o); o += 2 }
  return buf
}
