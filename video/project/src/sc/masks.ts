// Count / claim strings in the live UI that must never be readable in a video (claims rule).
// Rects are in page CSS px (1920 wide), matching src/live-layout.json and the 2x page textures.
export type Rect = { x: number; y: number; w: number; h: number };
// R(x, y, w, h, pad?) - pad (default 10 css px) is how far the blur reaches around the rect; one-line count masks use 3-4 so they never touch the title above.
const R = (x: number, y: number, w: number, h: number, _pad = 10): Rect => ({ x, y, w, h });
export const MASKS: Record<string, Rect[]> = {
  // verified by OCR of the full-page textures (public/textures/live/*-raw.png)
  video: [R(121, 222, 364, 16, 4), R(1818, 813, 74, 12), R(60, 905, 1860, 360)], // "15+ models", "28 examples", gallery band incl. the "...IS OPEN SOURCE" thumbnail and caption
  image: [R(121, 222, 244, 16, 4), R(145, 613, 612, 18, 4), R(1818, 813, 74, 12)],
  cinema: [R(1842, 969, 74, 12)],
  director: [R(115, 220, 445, 18, 4), R(185, 386, 175, 22), R(425, 1195, 730, 24), R(825, 695, 310, 160, 3)], // "48 agents" x3; last = the empty player's icon and "No video loaded" text (smooth fill) (sub-line, chat title, greeting)
  edit: [R(121, 222, 510, 16, 4)], // "16 AI editing tools"
  avatar: [R(1802, 1042, 74, 12)],
  character: [R(1795, 1338, 90, 20)], // "20 examples"
  influencer: [R(1215, 2295, 110, 50)],
  'ai-vfx': [R(386, 589, 414, 34)], // "AI Effects 64 / Motion 47 / VFX 9"
  effects: [R(121, 272, 430, 16, 4), R(100, 414, 960, 26), R(1050, 496, 690, 20)], // "200+ effects", tab counts
  workbench: [R(70, 2044, 225, 44)], // "154 motion cards"
  templates: [R(153, 481, 665, 18), R(812, 378, 82, 24), R(95, 666, 190, 28)], // "60+ templates", "4+ Prompts", "Social Media 8"
  community: [R(95, 1620, 190, 22), R(95, 1652, 185, 28), R(95, 1937, 190, 28), R(95, 2220, 190, 28)], // "292 templates in 20 categories", per-category counts
  apps: [R(95, 2128, 110, 30), R(150, 1030, 215, 22), R(150, 1050, 290, 20), R(510, 1050, 100, 20), R(150, 1330, 80, 20), R(510, 1534, 215, 40)], // "20+ models", "16 tools", "15+ models", "200+ effects"
  storyboard: [],
  lipsync: [],
  'video-agent': [R(920, 1583, 145, 24)], // "View Code examples 4"
};
