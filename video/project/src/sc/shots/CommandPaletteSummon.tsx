// command-palette-summon (interaction) ported to the real Video Agent page.
// Demo: demos/interaction/command-palette-summon/CommandPaletteSummon.tsx (timeline kept frame for frame).
// The "palette" is built only from real slices of the page: heading, input box (real placeholder), the
// real 'Prompt Examples' chips as the staggered rows. No typing: the two key beats become focus-ring ignitions.
import React from 'react';
import { useCurrentFrame, interpolate, Easing } from 'remotion';
import { PageTexture, Slice } from '../Slice';
import { BRAND, beatF } from '../beat';

export const PALETTE_BEATS = 9; // ~133 frames
export const PALETTE_SFX_HINTS = [
  { at: 12, kind: 'whoosh', note: 'soft summon swell as the page dims' },
  { at: 22, kind: 'impact', note: 'light thud, panel lands (overshoot peak f27)' },
  { at: 32, kind: 'click', note: 'first chip lifts in; 4f stagger ticks' },
  { at: 62, kind: 'click', note: 'key-cap 1: focus ring ignites' },
  { at: 78, kind: 'click', note: 'key-cap 2: ring pulse' },
  { at: 94, kind: 'pop', note: 'first chip highlighted' },
] as const;

const CL = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const DIM0 = 12, DIM1 = 22, PANEL_IN = 18, ROWS_START = 32, KEY1 = 62, KEY2 = 78, HL = 94, BLINK_END = 104;

// page CSS px (texture 1920 wide). Everything below is cut from the real page.
const OFF_Y = 895; // page y shown at screen top
const CARD = { x: 560, y: 1232, w: 870, h: 366 };
const HEAD = { x: 640, y: 1262, w: 710, h: 78 };
const BOX = { x: 610, y: 1363, w: 768, h: 161 };
const CHIP_Y = 1546, CHIP_H = 26;
// cut points midway between the real chips / label
const CUTS = [636, 751, 872, 995, 1119, 1209, 1348];
const CX = CARD.x + CARD.w / 2, CY = CARD.y + CARD.h / 2;

export const CommandPaletteSummon: React.FC<{ D: number }> = ({ D }) => {
  const f = useCurrentFrame();
  void D; // everything settles by f104; the rest is the still hold

  const dim = interpolate(f, [DIM0, DIM1], [0, 0.55], { easing: Easing.inOut(Easing.cubic), ...CL });
  const blur = interpolate(f, [DIM0, DIM1], [0, 10], { easing: Easing.inOut(Easing.cubic), ...CL });

  const up = f < PANEL_IN + 9;
  const k = up
    ? interpolate(f, [PANEL_IN, PANEL_IN + 9], [0, 1], { easing: Easing.out(Easing.cubic), ...CL })
    : interpolate(f, [PANEL_IN + 9, PANEL_IN + 15], [1, 0], { easing: Easing.inOut(Easing.cubic), ...CL });
  const panelY = up ? -20 + 28 * k : 8 * k; // -20 -> +8 overshoot -> 0
  const panelS = up ? 1.12 + 0.1 * k : 1.2 + 0.02 * k; // pop forward, overshoot, settle at 1.2
  const panelOp = interpolate(f, [PANEL_IN, PANEL_IN + 7], [0, 1], CL);

  // key beats -> focus ring (lime) ignites at KEY1, pulses at KEY2
  const ring = interpolate(f, [KEY1, KEY1 + 8], [0, 1], { easing: Easing.out(Easing.cubic), ...CL });
  const pulse = interpolate(f, [KEY2, KEY2 + 4, KEY2 + 12], [0, 1, 0], CL);
  const press1 = interpolate(f, [KEY1, KEY1 + 3, KEY1 + 8], [0, 1, 0], CL);
  const boxS = 1 - 0.006 * Math.max(press1, pulse);
  const hl = interpolate(f, [HL, HL + 10], [0, 1], CL);
  const cursorOn = f >= BLINK_END ? true : (f - PANEL_IN) % 16 < 8;
  const cursorOp = f < KEY1 - 4 ? (f >= PANEL_IN + 8 && cursorOn ? 1 : 0) : f >= BLINK_END || cursorOn ? 1 : 0;

  const chips = CUTS.slice(0, -1).map((x0, i) => {
    const w = CUTS[i + 1] - x0;
    const s = ROWS_START + i * 4;
    const op = interpolate(f, [s, s + 8], [0, 1], CL);
    const y = interpolate(f, [s, s + 8], [12, 0], { easing: Easing.out(Easing.cubic), ...CL });
    return (
      <div key={i} style={{ position: 'absolute', left: x0, top: CHIP_Y, opacity: op, transform: `translateY(${y}px)` }}>
        <Slice page="video-agent" rect={{ x: x0, y: CHIP_Y, w, h: CHIP_H }} style={{ background: '#0a0a0a' }} />
      </div>
    );
  });

  return (
    <div style={{ width: 1920, height: 1080, background: BRAND.bg, position: 'relative', overflow: 'hidden' }}>
      <div style={{ position: 'absolute', inset: 0, filter: f < DIM0 ? undefined : `blur(${blur}px)` }}>
        <div style={{ position: 'absolute', left: 0, top: -OFF_Y }}>
          <PageTexture page="video-agent" />
        </div>
      </div>
      <div style={{ position: 'absolute', inset: 0, background: `rgba(5,7,11,${dim})` }} />

      {f >= PANEL_IN && (
        <div
          style={{
            position: 'absolute', left: 0, top: -OFF_Y, width: 1920, height: 2400, opacity: panelOp,
            transformOrigin: `${CX}px ${CY}px`,
            transform: `translateY(${panelY}px) scale(${panelS})`,
          }}
        >
          <div
            style={{
              position: 'absolute', left: CARD.x, top: CARD.y, width: CARD.w, height: CARD.h, borderRadius: 22,
              background: '#0a0a0a', border: '1.5px solid rgba(255,255,255,0.12)',
              boxShadow: '0 28px 90px rgba(0,0,0,0.65), 0 0 0 1px rgba(217,255,0,0.08)',
            }}
          />
          <div style={{ position: 'absolute', left: HEAD.x, top: HEAD.y }}>
            <Slice page="video-agent" rect={HEAD} style={{ background: '#0a0a0a' }} />
          </div>
          <div style={{ position: 'absolute', left: BOX.x, top: BOX.y, width: BOX.w, height: BOX.h, transform: `scale(${boxS})` }}>
            <Slice page="video-agent" rect={BOX} radius={12} />
            <div
              style={{
                position: 'absolute', inset: -1, borderRadius: 13, boxSizing: 'border-box',
                border: `2px solid rgba(217,255,0,${ring})`,
                boxShadow: `0 0 ${18 + 22 * pulse}px rgba(217,255,0,${0.4 * ring + 0.35 * pulse})`,
              }}
            />
            <div style={{ position: 'absolute', left: 14, top: 18, width: 2, height: 24, background: BRAND.lime, opacity: cursorOp }} />
          </div>
          {chips}
          <div
            style={{
              position: 'absolute', left: 757, top: CHIP_Y - 1, width: 111, height: CHIP_H + 2, borderRadius: 14,
              boxSizing: 'border-box', border: `1.5px solid rgba(217,255,0,${hl})`,
              background: `rgba(217,255,0,${0.14 * hl})`, boxShadow: `0 0 14px rgba(217,255,0,${0.35 * hl})`,
              opacity: interpolate(f, [ROWS_START, ROWS_START + 8], [0, 1], CL),
            }}
          />
        </div>
      )}
    </div>
  );
};

export const _beatsFrames = beatF(PALETTE_BEATS);
