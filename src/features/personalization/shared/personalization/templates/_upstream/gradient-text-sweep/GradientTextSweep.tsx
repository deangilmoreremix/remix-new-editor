// ---------------------------------------------------------------------------
// SMARTVIDEO GO AI — Phase 4 upstream template (batch 3a)
// template id : gradient-text-sweep
// upstream    : https://github.com/deangilmoreremix/free-remotion-templates (main @ f648980e528defb7594e24c6447055f0540f340b)
// upstream src: src/components/gradient-text-sweep/GradientTextSweep.tsx
// license     : MIT License — Copyright (c) 2026 Trimora Inc. (RenderComp). The MIT copyright notice and permission notice must be retained in all copies or substantial portions of the software.
// Upstream code is reproduced verbatim apart from this header comment and the export-only additions marked `ADDED (export only)` (slice designs2: edited copy, hash re-pinned on purpose).
// ---------------------------------------------------------------------------
// SPDX-FileCopyrightText: 2026 Trimora Inc.
// SPDX-License-Identifier: MIT
import React from "react";
import {
  AbsoluteFill,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { offCenterRadial } from "../../designs/webExportCompat/compat";
import { ExportGroupMarker } from "../../designs/webExportCompat/ExportGroupMarker";
import { alignClipTextBox, snapTransformedOrigin } from "../../designs/webExportCompat/pixelAlign";

export const FPS = 30;
export const DURATION_FRAMES = 110;

export type GradientTextSweepProps = {
  backgroundColor: string;
  accentColor: string;
  textColor: string;
  headline: string;
  subline: string;
  /**
   * ADDED (export only). The web renderer (1) draws nothing for the off-centre ambient `radial-gradient(circle at 50% 46%, ...)` and (2) paints a
   * `text-shadow` UNDER a transparent-fill gradient-clipped text, while a browser paints it OVER the gradient inside the glyphs (measured: the
   * glyph interior is tinted about 18 % towards the accent colour). Export-only: the glow is a centred gradient in a moved box and the gradient
   * text colours carry that tint.
   */
  exportCompat?: boolean;
};

export const defaultGradientTextSweepProps: GradientTextSweepProps = {
  backgroundColor: "#050818",
  accentColor: "#22d3ee",
  textColor: "#ecfeff",
  headline: "BUILD BOLD",
  subline: "ACME INC.",
};

const FONT = '-apple-system, "Segoe UI", Roboto, sans-serif';

export const GradientTextSweep: React.FC<GradientTextSweepProps> = ({
  backgroundColor,
  accentColor,
  textColor,
  headline,
  subline,
  exportCompat = false,
}) => {
  const frame = useCurrentFrame();
  const { width, height, fps } = useVideoConfig();
  // ADDED (export only): the clipped-text block sits on whole pixels so the renderer composites its glyph layer 1:1 (pixelAlign.ts).
  const titleRef = React.useRef<HTMLSpanElement>(null);
  const groupRef = React.useRef<HTMLDivElement>(null);
  React.useLayoutEffect(() => {
    // the group is snapped first (a browser rounds the box of a transformed element), then the clipped-text block inside it
    if (exportCompat && groupRef.current) snapTransformedOrigin(groupRef.current);
    if (exportCompat && titleRef.current) alignClipTextBox(titleRef.current);
  });

  const title = String(headline || "BUILD BOLD").toUpperCase();
  const sub = String(subline || "").toUpperCase();

  // Headline sizing relative to canvas; shrink slightly for long strings.
  const baseFont = Math.round(height * 0.155);
  const lenAdj = Math.min(1, 14 / Math.max(title.length, 1));
  const fontSize = Math.round(baseFont * (0.7 + 0.3 * lenAdj));
  const subFontSize = Math.round(fontSize * 0.2);

  // Entrance: subtle scale-in + fade as the headline settles.
  const enter = spring({
    frame: frame - 4,
    fps,
    config: { damping: 18, stiffness: 90 },
    durationInFrames: 26,
  });
  const scale = interpolate(enter, [0, 1], [0.86, 1]);
  const enterOpacity = interpolate(enter, [0, 1], [0, 1], {
    extrapolateRight: "clamp",
  });
  const dy = interpolate(enter, [0, 1], [height * 0.04, 0]);

  // Animated gradient sheen sweeping L->R across the glyphs, looping.
  const sweepStart = 14;
  const sweepPeriod = 56;
  const sweepLocal = ((frame - sweepStart) % sweepPeriod + sweepPeriod) % sweepPeriod;
  const sweepActive = frame >= sweepStart;
  // Position of the bright band as a percentage across the text (-20% .. 120%).
  const bandPos = interpolate(sweepLocal, [0, sweepPeriod], [-20, 120]);

  // The text gradient: base text color with a moving accent-colored highlight.
  const sheen = sweepActive ? 1 : 0;
  const glyphColor = textColor;
  const textGradient = `linear-gradient(100deg, ${glyphColor} 0%, ${glyphColor} ${Math.max(
    0,
    bandPos - 18
  )}%, ${accentColor} ${bandPos}%, ${glyphColor} ${Math.min(
    100,
    bandPos + 18
  )}%, ${glyphColor} 100%)`;
  const ambient = exportCompat
    ? offCenterRadial({ shape: "circle", width, height, cx: width * 0.5, cy: height * 0.46, stops: [{ color: `${accentColor}26`, at: 0 }, { color: `${accentColor}00`, at: 0.58 }] })
    : null;

  // Underline accent that draws in after the headline lands.
  const underline = spring({
    frame: frame - 22,
    fps,
    config: { damping: 20, stiffness: 80 },
    durationInFrames: 24,
  });

  // Subline rises from below once the headline is set.
  const subEnter = spring({
    frame: frame - 30,
    fps,
    config: { damping: 20, stiffness: 90 },
    durationInFrames: 22,
  });
  const subDy = interpolate(subEnter, [0, 1], [subFontSize * 1.2, 0]);
  const subOpacity = interpolate(subEnter, [0, 1], [0, 1], {
    extrapolateRight: "clamp",
  });

  // Hold opacity near the end so the final frame is never blank.
  const fadeOut = interpolate(
    frame,
    [DURATION_FRAMES - 10, DURATION_FRAMES],
    [1, 0.94],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" }
  );

  const underlineW = Math.round(fontSize * 3.2);

  return (
    <AbsoluteFill
      style={{
        backgroundColor,
        fontFamily: FONT,
        overflow: "hidden",
        opacity: fadeOut,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      {/* Ambient radial glow */}
      {ambient ? (
        <AbsoluteFill style={{ opacity: 0.5, overflow: "hidden" }}>
          <div style={{ position: "absolute", left: ambient.left, top: ambient.top, width: ambient.width, height: ambient.height, background: ambient.background }} />
        </AbsoluteFill>
      ) : (
      <AbsoluteFill
        style={{
          background: `radial-gradient(circle at 50% 46%, ${accentColor}26 0%, ${accentColor}00 58%)`,
          opacity: 0.5,
        }}
      />
      )}

      <div
        ref={groupRef}
        style={{
          position: "relative",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          transform: `translateY(${dy}px) scale(${scale})`,
          opacity: enterOpacity,
        }}
      >
        <ExportGroupMarker />
        <span
          ref={titleRef}
          data-gts-title=""
          style={{
            ...(exportCompat ? { position: "relative" as const } : null),
            fontSize,
            fontWeight: 800,
            letterSpacing: Math.round(fontSize * 0.01),
            lineHeight: 1,
            textAlign: "center",
            color: textColor,
            backgroundImage: textGradient,
            WebkitBackgroundClip: "text",
            backgroundClip: "text",
            WebkitTextFillColor: sheen ? "transparent" : textColor,
            textShadow: exportCompat ? undefined : `0 0 ${Math.round(fontSize * 0.18)}px ${accentColor}55`,
          }}
        >
          {title}
        </span>

        {exportCompat ? (
          // ADDED (export only): the renderer paints a `text-shadow` on this gradient-clipped text with the glyph colours (a pale halo
          // instead of the accent glow; measured 2.24 % vs 0.35 % without it), so the glow is a blurred accent copy of the headline. Slice final42: it is
          // painted OVER the gradient glyphs (a browser paints a text-shadow over the background-clip:text gradient, so the interior is tinted by the blurred
          // coverage, strongest near the edges) instead of the earlier flat 18 % colour mix.
          <span
            data-export-glow=""
            aria-hidden
            style={{
              position: "absolute",
              left: 0,
              right: 0,
              top: 0,
                            fontSize,
              fontWeight: 800,
              letterSpacing: Math.round(fontSize * 0.01),
              lineHeight: 1,
              textAlign: "center",
              color: `${accentColor}55`,
              filter: `blur(${Math.round(fontSize * 0.09)}px)`,
            }}
          >
            {title}
          </span>
        ) : null}

        {/* Accent underline drawing L->R */}
        <div
          style={{
            marginTop: Math.round(fontSize * 0.16),
            width: Math.round(underlineW * underline),
            height: Math.max(3, Math.round(fontSize * 0.045)),
            background: `linear-gradient(90deg, ${accentColor}00, ${accentColor}, ${accentColor}00)`,
            borderRadius: 999,
            opacity: 0.9,
          }}
        />

        {sub.length > 0 ? (
          <span
            data-gts-sub=""
            style={{
              marginTop: Math.round(fontSize * 0.22),
              fontSize: subFontSize,
              fontWeight: 600,
              letterSpacing: Math.round(subFontSize * 0.35),
              color: accentColor,
              transform: `translateY(${subDy}px)`,
              opacity: subOpacity,
            }}
          >
            {sub}
          </span>
        ) : null}
      </div>
    </AbsoluteFill>
  );
};

export default GradientTextSweep;
