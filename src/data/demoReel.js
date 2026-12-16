// The long "Watch What You Can Make" reel: every studio tour joined into one video.
// Built by scripts/demo-reel/build-reel.mjs and uploaded to the public `tour-videos` bucket by
// scripts/demo-reel/upload-reel.mjs.

export const DEMO_REEL_BASE =
  'https://bzxohkrxcwodllketcpz.supabase.co/storage/v1/object/public/tour-videos/reel';

export const DEMO_REEL = {
  src: `${DEMO_REEL_BASE}/demo-reel.mp4`,
  poster: `${DEMO_REEL_BASE}/poster.webp`,
  captions: `${DEMO_REEL_BASE}/demo-reel.vtt`,
  chapters: `${DEMO_REEL_BASE}/reel.json`,
};
