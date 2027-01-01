// ---------------------------------------------------------------------------
// SMARTVIDEO GO AI — Phase 4 upstream template (batch 3a)
// template id : shatter-reveal
// upstream    : https://github.com/deangilmoreremix/free-remotion-templates (main @ f648980e528defb7594e24c6447055f0540f340b)
// upstream src: src/components/shatter-reveal/ShatterReveal.tsx
// license     : MIT License — Copyright (c) 2026 Trimora Inc. (RenderComp). The MIT copyright notice and permission notice must be retained in all copies or substantial portions of the software.
// Upstream code is reproduced verbatim apart from this header comment and the export-only additions marked `ADDED (export only)` (slice designs2: edited copy, hash re-pinned on purpose).
// ---------------------------------------------------------------------------
// SPDX-FileCopyrightText: 2026 Trimora Inc.
// SPDX-License-Identifier: MIT
// Reverse-shatter reveal: fragments start scattered/rotated and converge into a
// single picture tile, then an accent bar wipes in and a subtitle fades up.
import React from "react";
import {
  AbsoluteFill,
  Easing,
  interpolate,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { ExportGroupMarker } from "../../designs/webExportCompat/ExportGroupMarker";
import { useWebExportCompat } from "../../designs/webExportCompat/compat";
import { ShatterCanvasExport, parseTileFill } from "../../designs/webExportCompat/ShatterCanvasExport";

export const FPS = 30;
export const DURATION_FRAMES = 120;

// ADDED (export only): CSS text-shadow blur radius 30px is a Gaussian of sigma 15px.
const SHADOW_SIGMA = 15;

// ADDED (export only): once converged the canvas draws the tile as ONE window (no seams, no per-fragment clip).
const SETTLED_FRAGMENT = [{ col: 0, row: 0, offsetX: 0, offsetY: 0, rotation: 0 }];

const FONT = '-apple-system, "Segoe UI", Roboto, sans-serif';

// Deterministic seeded PRNG (LCG) so the scatter layout is stable per render.
function seededRandom(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 16807 + 0) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

export type ShatterRevealProps = {
  /** Main headline shown on the reassembled tile */
  title: string;
  /** Sub line revealed at the bottom (empty string hides it) */
  subtitle: string;
  /** Number of fragments the tile shatters into */
  pieces: number;
  /** Maximum scatter distance in px */
  spread: number;
  /** Headline text color */
  textColor: string;
  /** Scene background color */
  background: string;
  /** Tile background (gradient or solid) */
  tileBackground: string;
  /** Accent bar color */
  accentColor: string;
};

export const defaultShatterRevealProps: ShatterRevealProps = {
  title: "Reveal",
  subtitle: "Fragments converge into focus",
  pieces: 36,
  spread: 280,
  textColor: "#ffffff",
  background: "#050913",
  tileBackground:
    "linear-gradient(135deg, #1d4ed8 0%, #7c3aed 50%, #db2777 100%)",
  accentColor: "#facc15",
};

export const ShatterReveal: React.FC<ShatterRevealProps> = ({
  title,
  subtitle,
  pieces,
  spread,
  textColor,
  background,
  tileBackground,
  accentColor,
}) => {
  const frame = useCurrentFrame();
  const exporting = useWebExportCompat();
  const { width, height } = useVideoConfig();
  const scale = Math.min(width, height);

  // --- Shatter atom timing (delay=2, duration=48, ease-out) ---
  const SHATTER_DELAY = 2;
  const SHATTER_DURATION = 48;
  const progress = interpolate(
    frame,
    [SHATTER_DELAY, SHATTER_DELAY + SHATTER_DURATION],
    [0, 1],
    {
      easing: Easing.out(Easing.ease),
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    }
  );

  // --- Lower-third reveals ---
  const subtitleOpacity = interpolate(frame, [60, 90], [0, 1], {
    easing: Easing.out(Easing.cubic),
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const barScale = interpolate(frame, [70, 100], [0, 1], {
    easing: Easing.out(Easing.cubic),
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  // Build the deterministic fragment grid (inlined from the shared atom).
  const safePieces = Math.max(1, Math.floor(pieces));
  const rand = seededRandom(42);
  const cols = Math.ceil(Math.sqrt(safePieces));
  const rows = Math.ceil(safePieces / cols);
  const pieceWidth = 100 / cols;
  const pieceHeight = 100 / rows;

  const fragments = Array.from({ length: safePieces }, (_, i) => {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const offsetX = (rand() - 0.5) * 2 * spread * (1 - progress);
    const offsetY = (rand() - 0.5) * 2 * spread * (1 - progress);
    const rotation = (rand() - 0.5) * 360 * (1 - progress);
    return { key: i, col, row, offsetX, offsetY, rotation };
  });

  // The original framed the tile with an inset of 80px on a 1080-tall canvas
  // (~7.4%). Keep it proportional so the layout scales with the canvas.
  const inset = scale * 0.074;

  // The tile reassembles a single picture: each fragment is a window onto the
  // full tile, repositioned/rotated by its scatter offset.
  // ADDED (export only): the web renderer draws a glyph TWICE when the element has a text-shadow (once with the shadow, once plainly), so the
  // anti-aliased glyph edges come out heavier than in the browser (an edge pixel of 216 became 238; 0.49 % of the frame differed on a settled
  // frame, 0.02 % without the shadow). Once the fragments have converged, while exporting, the shadow is drawn by a separate blurred copy of the title BEHIND it (absolutely
  // positioned inside the same flex box, so it is laid out at the same place) and the title itself has no shadow.
  // Only once the fragments have converged (progress 1): while they move and rotate the plain text-shadow measured the same or better (1.09 % vs 1.11 %).
  // ADDED (export only): while exporting, the fragments are drawn on one canvas (ShatterCanvasExport) and the DOM fragment is only a hidden, unrotated
  // measuring copy of the tile. Falls back to the DOM fragments when the tile background is not a plain gradient or colour.
  const measureRef = React.useRef<HTMLDivElement>(null);
  const canvasMode = exporting && parseTileFill(tileBackground) !== null;
  const separateShadow = exporting && progress >= 1 && !canvasMode;
  const titleStyle: React.CSSProperties = {
    fontFamily: FONT,
    fontSize: scale * 0.26,
    fontWeight: 900,
    color: textColor,
    letterSpacing: scale * 0.013,
    lineHeight: 1,
    textShadow: separateShadow ? "none" : "0 6px 30px rgba(0,0,0,0.3)",
  };
  const tileContent = (
    <div
      ref={canvasMode ? measureRef : undefined}
      style={{
        position: "absolute",
        inset: 0,
        background: tileBackground,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      {separateShadow ? (
        <div
          aria-hidden
          data-export-text-shadow
          style={{
            ...titleStyle,
            position: "absolute",
            color: "rgba(0,0,0,0.3)",
            filter: `blur(${SHADOW_SIGMA}px)`,
            transform: "translateY(6px)",
          }}
        >
          {title}
        </div>
      ) : null}
      <div data-shatter-title style={titleStyle}>{title}</div>
    </div>
  );

  return (
    <AbsoluteFill style={{ background }}>
      <div
        style={{
          position: "absolute",
          top: inset,
          left: inset,
          right: inset,
          bottom: inset,
        }}
      >
        <div style={{ position: "relative", width: "100%", height: "100%" }}>
          {(canvasMode ? fragments.slice(0, 1) : fragments).map((frag) => (
            <div
              key={frag.key}
              style={{
                position: "absolute",
                left: `${frag.col * pieceWidth}%`,
                top: `${frag.row * pieceHeight}%`,
                width: `${pieceWidth}%`,
                height: `${pieceHeight}%`,
                overflow: "hidden",
                opacity: canvasMode ? 0 : progress,
                transform: canvasMode ? "none" : `translate(${frag.offsetX}px, ${frag.offsetY}px) rotate(${frag.rotation}deg)`,
              }}
            >
              {/* ADDED (export only): composite the faded fragment as a group (see ExportGroupMarker). */}
              {progress < 1 && !canvasMode ? <ExportGroupMarker /> : null}
              <div
                style={{
                  position: "absolute",
                  left: `-${frag.col * 100}%`,
                  top: `-${frag.row * 100}%`,
                  width: `${cols * 100}%`,
                  height: `${rows * 100}%`,
                }}
              >
                {tileContent}
              </div>
            </div>
          ))}
        </div>
      </div>

      {canvasMode ? (
        <ShatterCanvasExport
          width={width}
          height={height}
          originX={inset}
          originY={inset}
          boxWidth={width - inset * 2}
          boxHeight={height - inset * 2}
          cols={progress >= 1 ? 1 : cols}
          rows={progress >= 1 ? 1 : rows}
          fragments={progress >= 1 ? SETTLED_FRAGMENT : fragments}
          opacity={progress}
          tileBackground={tileBackground}
          measureRef={measureRef}
        />
      ) : null}

      <AbsoluteFill
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "flex-end",
          gap: scale * 0.017,
          padding: scale * 0.059,
          pointerEvents: "none",
        }}
      >
        <div
          style={{
            width: scale * 0.222,
            height: scale * 0.0046,
            background: accentColor,
            transform: `scaleX(${barScale})`,
            transformOrigin: "left center",
          }}
        />
        {subtitle ? (
          <div
            style={{
              fontFamily: FONT,
              fontSize: scale * 0.03,
              color: textColor,
              opacity: subtitleOpacity * 0.85,
              letterSpacing: scale * 0.0037,
            }}
          >
            {subtitle}
          </div>
        ) : null}
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

export default ShatterReveal;
