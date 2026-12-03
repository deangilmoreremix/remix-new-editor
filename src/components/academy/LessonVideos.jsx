// The videos a Studio Tours lesson explains, as real players on the Learn tab. The See tab shows the same videos as a
// gallery; here they sit right above the written explanation. Nothing downloads until a video is played.
import React from 'react';
import { getAssetById } from '../../data/academyAssets.js';

const cardCls = 'rounded-2xl border border-white/10 bg-white/[0.03] p-4';

export function LessonVideos({ assetIds }) {
  const assets = (assetIds || []).map(getAssetById).filter((a) => a && a.videoSrc);
  if (!assets.length) return null;
  return (
    <div className="grid gap-3 md:grid-cols-2" data-testid="lesson-videos">
      {assets.map((a, i) => (
        <div key={a.id} className={cardCls + (assets.length > 2 && i === 0 ? ' md:col-span-2' : '')}>
          <p className="text-sm font-semibold text-white mb-2">{a.title}</p>
          <video
            controls
            preload="none"
            playsInline
            poster={a.thumbnail}
            src={a.videoSrc}
            aria-label={a.title}
            className="w-full rounded-xl bg-black aspect-video"
          />
          <p className="text-xs text-white/60 leading-relaxed mt-2">{a.description}</p>
        </div>
      ))}
    </div>
  );
}
