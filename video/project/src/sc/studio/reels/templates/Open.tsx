// pill-chip-slot-cycle-handled (typography). Tuned values kept: switch points [0.25,0.47,0.69], window 0.12, inOutCubic,
// chip 48px / radius 99 / #1a1c24 / width = measured text + 74, ghosts -38/+58 at 0.13 opacity with half-speed parallax,
// side text 30px/800 flex:none, chip text 22px/700, light #fbfbfd ground. Surface: words are the studio's own step labels.
import React, { useLayoutEffect, useRef, useState } from 'react';
import { DesignStage, E, lerp, seg, useT } from '../../../Motion';
import { BRAND } from '../../../beat';

const WORDS = ['Categories', 'Industry templates', 'Advanced controls', 'AI enhancer'];
const FONT = `700 22px ${BRAND.font}`;
const FALLBACK = WORDS.map((w) => w.length * 13 + 74);
const SIDE: React.CSSProperties = { color: '#15171d', fontWeight: 800, fontSize: 30, letterSpacing: -0.5, flex: 'none', fontFamily: BRAND.font };

export const Open: React.FC = () => {
  const t = useT();
  const measRef = useRef<HTMLDivElement>(null);
  const [widths, setWidths] = useState<number[]>(FALLBACK);
  useLayoutEffect(() => {
    const spans = measRef.current?.children;
    if (!spans) return;
    setWidths(WORDS.map((w, i) => ((spans[i] as HTMLElement).offsetWidth || w.length * 13) + 74));
  }, []);
  let pos = 0;
  for (const s0 of [0.25, 0.47, 0.69]) pos += seg(t, s0, s0 + 0.12, E.inOutCubic);
  const ci = Math.min(WORDS.length - 1, Math.floor(pos));
  const frac = pos - ci;
  const chipW = lerp(frac, widths[ci], widths[Math.min(ci + 1, WORDS.length - 1)]);
  const near = Math.round(pos);
  const roll = (pos - near) * 48 * 0.5;
  const settle = 1 - Math.min(1, Math.abs(pos - near) * 3);
  const ghost = (top: number): React.CSSProperties => ({ position: 'absolute', left: '50%', top, font: FONT, color: '#15171d', whiteSpace: 'nowrap', transform: `translateX(-50%) translateY(${-roll}px)`, opacity: 0.13 * (0.4 + settle * 0.6) });
  const fade = seg(t, 0, 0.06, E.outCubic);
  return (
    <DesignStage w={560} h={315} bg="#fbfbfd">
      <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: BRAND.font, opacity: fade }}>
        <div ref={measRef} style={{ position: 'absolute', visibility: 'hidden' }}>
          {WORDS.map((w) => <span key={w} style={{ whiteSpace: 'nowrap', font: FONT }}>{w}</span>)}
        </div>
        <div style={SIDE}>Templates</div>
        <div style={{ position: 'relative', flex: 'none' }}>
          <div style={{ position: 'relative', height: 48, width: chipW, margin: '0 14px', flex: 'none', borderRadius: 99, background: '#1a1c24', boxShadow: '0 8px 24px rgba(20,22,40,.22)', overflow: 'hidden' }}>
            <div style={{ position: 'absolute', left: 0, right: 0, top: 0, transform: `translateY(${-pos * 48}px)` }}>
              {WORDS.map((w) => (
                <div key={w} style={{ height: 48, display: 'flex', alignItems: 'center', gap: 11, paddingLeft: 20, whiteSpace: 'nowrap' }}>
                  <span style={{ width: 12, height: 12, borderRadius: 6, background: BRAND.lime, flex: 'none' }} />
                  <span style={{ font: FONT, color: '#fff' }}>{w}</span>
                </div>
              ))}
            </div>
          </div>
          <div style={ghost(-38)}>{near > 0 ? WORDS[near - 1] : ''}</div>
          <div style={ghost(58)}>{near < WORDS.length - 1 ? WORDS[near + 1] : ''}</div>
        </div>
      </div>
      <div style={{ position: 'absolute', left: 0, right: 0, bottom: 26, textAlign: 'center', fontFamily: BRAND.font, fontWeight: 800, fontSize: 15, letterSpacing: 1, color: '#15171d', opacity: 0.5 * seg(t, 0.8, 0.92, E.outCubic) }}>smartvid.app</div>
    </DesignStage>
  );
};
