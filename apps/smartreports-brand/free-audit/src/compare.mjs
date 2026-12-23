// "What changed since the last audit": compares two first-screen screenshots of the same site pixel by pixel (pixelmatch) and draws the
// differences in red over a faded copy of the new picture. Both pictures come from our own browser worker, but they are still decoded with a
// pixel limit.
import pixelmatch from 'pixelmatch';
import sharp from 'sharp';

const W = 800;
const H = 450;
const LIMIT = { limitInputPixels: 40_000_000, failOn: 'none' };
const raw = (buf) => sharp(buf, LIMIT).resize(W, H, { fit: 'fill' }).ensureAlpha().raw().toBuffer();

/** Returns { percent, changedPixels, diff } where diff is a JPEG, or throws when either picture cannot be read. */
export async function compareShots(before, after) {
  const [a, b] = await Promise.all([raw(before), raw(after)]);
  const out = Buffer.alloc(W * H * 4);
  const changedPixels = pixelmatch(a, b, out, W, H, { threshold: 0.12, includeAA: false, alpha: 0.35, diffColor: [255, 40, 60] });
  const diff = await sharp(out, { raw: { width: W, height: H, channels: 4 } }).jpeg({ quality: 70 }).toBuffer();
  return { percent: Math.round((1000 * changedPixels) / (W * H)) / 10, changedPixels, diff };
}
