// [remix] A small demo-clip player for answers in the editor's assistant: poster until played, muted, looping, never autoplays
// (so it also respects prefers-reduced-motion), loads nothing until play (preload="none"), controls for keyboard and screen readers.
// Clip data always comes from src/data/timelineClips.json via the shared helper, never from model text.
import { formatClipDuration } from '../../lib/help/assistant-clips';

export interface HelpClipData { id: string; title: string; summary?: string; seconds: number; video: string; poster: string }

export function HelpClip({ clip }: { clip: HelpClipData }) {
  return (
    <figure className="help-clip" data-testid={`help-clip-${clip.id}`}>
      <video
        className="help-clip__video"
        src={clip.video}
        poster={clip.poster}
        controls
        muted
        loop
        playsInline
        preload="none"
        aria-label={`${clip.title} demo video`}
      >
        <a href={clip.video}>Watch: {clip.title}</a>
      </video>
      <figcaption className="help-clip__cap">{clip.title} · {formatClipDuration(clip.seconds)}</figcaption>
    </figure>
  );
}
