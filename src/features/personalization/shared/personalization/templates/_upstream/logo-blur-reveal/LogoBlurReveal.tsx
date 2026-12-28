// ---------------------------------------------------------------------------
// SMARTVIDEO GO AI — Phase 2 upstream template
// template id : logo-blur-reveal
// upstream    : https://github.com/deangilmoreremix/free-remotion-templates (main @ f648980e528defb7594e24c6447055f0540f340b)
// upstream src: src/components/logo-blur-reveal/LogoBlurReveal.tsx
// license     : MIT License — Copyright (c) 2026 Trimora Inc. (RenderComp). The MIT copyright notice and permission notice must be retained in all copies or substantial portions of the software.
// Upstream code is reproduced verbatim apart from this header comment.
// ---------------------------------------------------------------------------
// SPDX-FileCopyrightText: 2026 Trimora Inc.
// SPDX-License-Identifier: MIT
// Animation essence: a wordmark resolves from a heavy out-of-focus blur to a
// crisp, sharp logo — paired with a subtle 1.08 -> 1.0 "lens focusing" scale
// and a fade-out at the very end.
// Fully self-contained: original `../types` definition is inlined below; no
// external/shared imports beyond react + remotion.
import React from "react";
import {
  AbsoluteFill,
  interpolate,
  useCurrentFrame,
  useVideoConfig,
  Easing,
} from "remotion";

export const FPS = 30;
export const DURATION_FRAMES = 120;

const FONT_FAMILY = '-apple-system, "Segoe UI", Roboto, sans-serif';

export type LogoBlurRevealProps = {
  /** Logo wordmark text to display */
  logoText: string;
  /** Starting blur amount (px) that resolves toward 0 */
  blurAmount: number;
  /** Reveal duration in seconds */
  revealDuration: number;
  /** Logo color */
  logoColor: string;
  /** Background color */
  backgroundColor: string;
  /** Font size (px) */
  fontSize: number;
  /** Overall duration in seconds */
  duration: number;
  /** ADDED (export only): the renderer blurs an element that also has an opacity about sqrt(2) times wider than a browser (probe: factor 0.7 gives 0.00 %, 1.0 gives 1.71 %), so the blur is divided by sqrt(2) and scaled like the element. */
  exportCompat?: boolean;
};

export const defaultLogoBlurRevealProps: LogoBlurRevealProps = {
  logoText: "HELLO",
  blurAmount: 40,
  revealDuration: 1.6,
  logoColor: "#0F172A",
  backgroundColor: "#F8FAFC",
  fontSize: 260,
  duration: 4,
};

export const LogoBlurReveal: React.FC<LogoBlurRevealProps> = ({
  logoText,
  blurAmount,
  revealDuration,
  logoColor,
  backgroundColor,
  fontSize,
  duration,
  exportCompat = false,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const totalFrames = Math.max(1, Math.floor(duration * fps));
  const revealFrames = Math.max(1, Math.floor(revealDuration * fps));

  const progress = interpolate(frame, [0, revealFrames], [0, 1], {
    easing: Easing.out(Easing.cubic),
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  // Blur amount: blurAmount -> 0
  const blur = (1 - progress) * blurAmount;

  // Opacity: 0 -> 1
  const opacity = progress;

  // Subtle lens-focusing scale: 1.08 -> 1.0
  const scale = interpolate(progress, [0, 1], [1.08, 1.0]);

  // Fade-out over the final 0.4 seconds
  const fadeOutStart = totalFrames - Math.floor(fps * 0.4);
  const fadeOut = interpolate(frame, [fadeOutStart, totalFrames], [1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  return (
    <AbsoluteFill
      style={{
        backgroundColor,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        opacity: fadeOut,
      }}
    >
      <div
        style={{
          opacity,
          filter: `blur(${exportCompat ? blur * scale * Math.SQRT1_2 : blur}px)`,
          transform: `scale(${scale})`,
          fontFamily: FONT_FAMILY,
          fontSize,
          fontWeight: 900,
          color: logoColor,
          letterSpacing: "0.06em",
          lineHeight: 1,
          userSelect: "none",
        }}
      >
        {logoText}
      </div>
    </AbsoluteFill>
  );
};

export default LogoBlurReveal;
