// The 11-minute narrated walkthrough (VSL): how to build a personalized video with no AI credits.
// The four files live in the public `tour-videos` bucket under `vsl/` (uploaded by hand).

export const VSL_BASE =
  'https://bzxohkrxcwodllketcpz.supabase.co/storage/v1/object/public/tour-videos/vsl';

export const VSL_VIDEO = {
  title: 'The free walkthrough',
  src: `${VSL_BASE}/vsl.mp4`,
  poster: `${VSL_BASE}/poster.webp`,
  captions: `${VSL_BASE}/vsl.vtt`,
  chapters: `${VSL_BASE}/vsl.json`,
};
