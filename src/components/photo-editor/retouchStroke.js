/**
 * Stamps retouch dabs along a pointer path on a working picture ({data,width,height}).
 * Pure apart from the optional dirty-rect callback, so it is unit-testable without a canvas.
 */
import { dabPoints } from './brush.js';
import { dabClone, dabHeal, spotHeal, dabDodgeBurn, dabSmudge, createSmudge, dabBlur, dabSharpen, dabColorReplace, dabErase, unionRect } from './retouchBrushes.js';

export const RETOUCH_TOOLS = [
  { id: 'clone', label: 'Clone stamp', needsSource: true },
  { id: 'heal', label: 'Healing brush', needsSource: true },
  { id: 'spot', label: 'Spot heal' },
  { id: 'dodge', label: 'Dodge (lighten)' },
  { id: 'burn', label: 'Burn (darken)' },
  { id: 'smudge', label: 'Smudge' },
  { id: 'blur', label: 'Blur brush' },
  { id: 'sharpen', label: 'Sharpen brush' },
  { id: 'recolor', label: 'Colour replacement' },
  { id: 'erase', label: 'Soft eraser' },
];

const SPACING = { clone: 0.1, heal: 0.12, spot: 0.45, dodge: 0.08, burn: 0.08, smudge: 0.06, blur: 0.08, sharpen: 0.08, recolor: 0.1, erase: 0.08 };

export class RetouchStroke {
  /**
   * @param pic working picture (mutated)
   * @param o { tool, size (diameter, picture px), hardness, opacity, strength, range, color:[r,g,b], tolerance,
   *            offsetX, offsetY (clone/heal source offset in picture px), weight(x,y), sample:[r,g,b] }
   */
  constructor(pic, o) {
    this.pic = pic;
    this.o = { ...o, radius: Math.max(0.75, o.size / 2) };
    this.tool = o.tool;
    this.src = o.tool === 'clone' || o.tool === 'heal' ? { data: new Uint8ClampedArray(pic.data), width: pic.width, height: pic.height } : null;
    this.smudge = createSmudge();
    this.spacing = Math.max(1, o.size * (SPACING[o.tool] || 0.1));
    this.carry = 0; this.last = null; this.dirty = null;
    this.sample = o.sample || null;
  }

  dab(p) {
    const { pic, o } = this;
    const opt = { ...o, exposure: o.strength, mode: o.tool === 'burn' ? 'burn' : 'dodge' };
    let r = null;
    switch (this.tool) {
      case 'clone': r = dabClone(pic, this.src, p.x, p.y, opt); break;
      case 'heal': r = dabHeal(pic, this.src, p.x, p.y, opt); break;
      case 'spot': r = spotHeal(pic, p.x, p.y, opt); break;
      case 'dodge': case 'burn': r = dabDodgeBurn(pic, p.x, p.y, opt); break;
      case 'smudge': r = dabSmudge(pic, this.smudge, p.x, p.y, opt); break;
      case 'blur': r = dabBlur(pic, p.x, p.y, opt); break;
      case 'sharpen': r = dabSharpen(pic, p.x, p.y, opt); break;
      case 'recolor': r = dabColorReplace(pic, p.x, p.y, { ...opt, sample: this.sample }); break;
      case 'erase': r = dabErase(pic, p.x, p.y, opt); break;
      default: break;
    }
    this.dirty = unionRect(this.dirty, r);
  }

  begin(p) {
    if (this.tool === 'recolor' && !this.sample) {
      const x = Math.max(0, Math.min(this.pic.width - 1, Math.floor(p.x))); const y = Math.max(0, Math.min(this.pic.height - 1, Math.floor(p.y)));
      const i = (y * this.pic.width + x) * 4;
      this.sample = [this.pic.data[i], this.pic.data[i + 1], this.pic.data[i + 2]];
    }
    this.last = p; this.dab(p);
  }

  move(p) {
    if (!this.last) { this.begin(p); return; }
    const { pts, carry } = dabPoints(this.last, p, this.spacing, this.carry);
    pts.forEach((q) => this.dab(q));
    this.carry = carry; this.last = p;
  }

  /** Dirty rectangle since the last call (or null). */
  takeDirty() { const d = this.dirty; this.dirty = null; return d; }
}
