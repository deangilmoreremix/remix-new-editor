// Fitted from the BGM (analysis/beat_data.json, grid_drift.json). Source values are never edited.
export const FPS = 30;
export const SOURCE_BEAT0 = 7.9379; // s, first real kick of house-vibez.mp3
export const BEAT_INT = 0.49189; // s per beat (121.978 BPM)
export const OUTPUT_AUDIO_OFFSET_SEC = 0.0588; // measured by cross-correlating the rendered audio with the source BGM (render back-test): output audio lands 58.8 ms late
export const beatT = (n: number) => OUTPUT_AUDIO_OFFSET_SEC + n * BEAT_INT; // timeline seconds of beat n (BGM is trimmed so beat 0 = frame 0)
export const beatF = (n: number) => Math.round(beatT(n) * FPS);
export const bgmStartFrame = (fromBeat: number) => Math.round((SOURCE_BEAT0 + fromBeat * BEAT_INT) * FPS);
export const BRAND = { lime: '#d9ff00', bg: '#05070b', text: '#ffffff', font: 'Inter, system-ui, -apple-system, sans-serif' };
