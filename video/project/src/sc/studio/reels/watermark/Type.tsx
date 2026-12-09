// typing-code-block (typography) opener, ported from demos/typography/typing-code-block/TypingCodeBlock.tsx. Kept: token model with colours fixed at setup (never re-coloured at render),
// char typing typed = floor(seg(t,0.08,0.9) * chars), block cursor background #3a4468 on the next char only, row min-height 1.9em (no jump), 12px/1.9 lines, 8px/2px-tracked label,
// panel #10121a + #1c2030 border radius 8, ~0.52 chars/frame (44 chars over ~82f, matching the tuned 59 chars / 113f). Single panel (card advice: keep one side), centered and enlarged (design 12px -> 40px).
// Changed: code = studio name comment + the step-1 label (only allowed copy); label = 'smartvid.app'; lime hairline on the panel; the typing timeline is 100f and then still.
import React from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { E, seg } from '../../../Motion';
import { BRAND } from '../../../beat';
import { NAME, stepLabel } from './common';

const K = '#c792ea', ID = '#e8eaf0', ST = '#c3e88d', CM = '#546e7a';
const LINES: [string, string][][] = [[[`// ${NAME}`, CM]], [['1', K], ['  ', ID], [stepLabel(1), ST]]];
const FLAT: { ch: string; color: string; row: number }[] = [];
LINES.forEach((line, row) => { for (const [txt, color] of line) for (const ch of txt) FLAT.push({ ch, color, row }); });

export const TypeOpen: React.FC = () => {
  const f = useCurrentFrame();
  const t = Math.min(1, f / 100);
  const typed = Math.floor(seg(t, 0.08, 0.9) * FLAT.length);
  const rise = seg(f, 0, 14, E.outCubic);
  return (
    <AbsoluteFill style={{ background: '#0a0b10' }}>
      <div style={{ position: 'absolute', left: 190, top: 270, width: 1540, height: 540, background: '#10121a', border: '1px solid #1c2030', borderRadius: 24, padding: '34px 48px', boxSizing: 'border-box', fontFamily: '"SF Mono",Menlo,Consolas,monospace', fontSize: 56, lineHeight: 1.9,
        opacity: rise, transform: `translateY(${(1 - rise) * 24}px)`, boxShadow: `0 0 0 1px ${BRAND.lime}22, 0 30px 80px rgba(0,0,0,.6)` }}>
        <div style={{ fontSize: 24, letterSpacing: 6, color: '#4a5270', marginBottom: 26, fontFamily: BRAND.font, fontWeight: 900 }}>SMARTVID.APP</div>
        {LINES.map((_, row) => (
          <div key={row} style={{ minHeight: '1.9em', whiteSpace: 'pre' }}>
            {FLAT.map((c, i) => c.row === row ? (
              <span key={i} style={{ color: c.color, opacity: i <= typed ? 1 : 0, background: i === typed && typed < FLAT.length ? '#3a4468' : 'transparent' }}>{c.ch}</span>
            ) : null)}
          </div>
        ))}
      </div>
    </AbsoluteFill>
  );
};
