// [remix] Personalize-window designs on the timeline, drawn for real in the preview: each design is a Remotion component, so it plays
// in a paused @remotion/player that is seeked to the playhead (the export draws the same component through the composition).
import { lazy, Suspense, useEffect, useRef } from 'react';
import { Player, type PlayerRef } from '@remotion/player';
import type { OverlayClip } from '@cinegen/types/workspace';
// @ts-expect-error plain JS
import { brandFromProfile } from '../../../lib/personalization/brandFromProfile.js';
// @ts-expect-error plain JS
import { resolveOverlayText } from '../../../lib/editor/addons/overlayRender.js';

const FPS = 30;
const DesignOverlay = lazy(() => import('../../../features/personalization/shared/personalization/preview/DesignOverlay').then((m) => ({ default: m.DesignOverlay })));

interface Addon { designId?: string; text?: string; textSlotOverrides?: Record<string, string>; imageUrl?: string; color?: string; fontFamily?: string; opacity?: number; geometry?: { left: number; top: number; width: number; height: number } }
type Profile = Record<string, unknown> | null;

function Host({ addon, brand, width, height }: { addon: Addon; brand: unknown; width: number; height: number }) {
  const g = addon.geometry ?? { left: 0, top: 0, width: 100, height: 100 };
  return (
    <Suspense fallback={null}>
      <div style={{ position: 'absolute', left: `${g.left}%`, top: `${g.top}%`, width: `${g.width}%`, height: `${g.height}%`, opacity: (addon.opacity ?? 100) / 100 }}>
        <DesignOverlay
          designId={String(addon.designId)} text={addon.text?.trim() ? addon.text : undefined} textSlotOverrides={addon.textSlotOverrides}
          brand={brand as never} imageUrl={addon.imageUrl || undefined} width={width} height={height}
          boxWidthPx={(g.width / 100) * width} boxHeightPx={(g.height / 100) * height} color={addon.color} fontFamily={addon.fontFamily}
        />
      </div>
    </Suspense>
  );
}

function One({ overlay, currentTime, frame, profile }: { overlay: OverlayClip; currentTime: number; frame: { width: number; height: number }; profile: Profile }) {
  const ref = useRef<PlayerRef>(null);
  const addon = ((overlay.addon ?? {}) as Addon);
  const slots = addon.textSlotOverrides ? Object.fromEntries(Object.entries(addon.textSlotOverrides).map(([k, v]) => [k, typeof v === 'string' ? resolveOverlayText(v, profile) : v])) : undefined;
  const resolved = { ...addon, text: typeof addon.text === 'string' ? resolveOverlayText(addon.text, profile) : addon.text, textSlotOverrides: slots };
  const brand = brandFromProfile(profile);
  const local = Math.max(0, Math.round((currentTime - overlay.start) * FPS));
  useEffect(() => { ref.current?.seekTo(local); }, [local]);
  const total = Math.max(1, Math.round((overlay.end - overlay.start) * FPS));
  return (
    <Player
      ref={ref} component={Host} inputProps={{ addon: resolved, brand, width: frame.width, height: frame.height }}
      durationInFrames={total} compositionWidth={frame.width} compositionHeight={frame.height} fps={FPS}
      controls={false} clickToPlay={false} doubleClickToFullscreen={false} spaceKeyToPlayOrPause={false} acknowledgeRemotionLicense
      style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none', background: 'transparent' }}
    />
  );
}

export function DesignPreviewLayer({ overlays, currentTime, frame, profile }: { overlays: OverlayClip[]; currentTime: number; frame: { width: number; height: number }; profile: Profile }) {
  const designs = overlays.filter((o) => o.type === 'overlay-design' && (o.addon as Addon | undefined)?.designId);
  if (!designs.length) return null;
  return <div style={{ position: 'absolute', inset: 0, zIndex: 4, pointerEvents: 'none' }} data-testid="design-preview-layer">{designs.map((o) => <One key={o.id} overlay={o} currentTime={currentTime} frame={frame} profile={profile} />)}</div>;
}
