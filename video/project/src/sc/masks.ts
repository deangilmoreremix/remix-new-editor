// Count / claim strings in the live UI that must never be readable in a video (claims rule).
// Rects are in page CSS px (1920 wide), matching src/live-layout.json and the 2x page textures.
export type Rect = { x: number; y: number; w: number; h: number };
// R(x, y, w, h, pad?) - pad (default 10 css px) is how far the blur reaches around the rect; one-line count masks use 3-4 so they never touch the title above.
const R = (x: number, y: number, w: number, h: number, _pad = 10): Rect => ({ x, y, w, h });
export const MASKS: Record<string, Rect[]> = {
  // verified by OCR of the full-page textures (public/textures/live/*-raw.png)
  video: [R(121, 222, 364, 16, 4), R(1818, 813, 74, 12), R(60, 905, 1860, 360), R(165, 490, 92, 22, 3), R(106, 1547, 50, 20), R(364, 1566, 50, 20), R(623, 1562, 50, 20), R(881, 1566, 50, 20), R(1139, 1566, 50, 20), R(1397, 1521, 219, 61), R(1397, 1566, 50, 20), R(1656, 1566, 50, 20), R(106, 1967, 50, 20), R(364, 1967, 50, 20), R(623, 1967, 50, 20), R(881, 1948, 50, 20), R(1139, 1967, 50, 20), R(1397, 1922, 221, 42), R(1397, 1967, 50, 20), R(1656, 1967, 50, 20), R(106, 2323, 158, 42), R(106, 2368, 50, 20), R(364, 2368, 50, 20), R(623, 2368, 50, 20), R(881, 2323, 207, 42), R(881, 2368, 50, 20), R(1139, 2368, 50, 20), R(1397, 2368, 50, 20), R(1656, 2368, 50, 20)], // "15+ models", "28 examples", gallery band incl. the "...IS OPEN SOURCE" thumbnail and caption // + model names (chip and badges)
  image: [R(121, 222, 244, 16, 4), R(145, 613, 612, 18, 4), R(1818, 813, 74, 12), R(165, 490, 84, 21, 3)], // + model names (chip)
  cinema: [R(1842, 969, 74, 12), R(316, 549, 113, 24, 3), R(82, 1301, 50, 20), R(314, 1301, 50, 20), R(546, 1301, 50, 20), R(778, 1301, 50, 20), R(1010, 1301, 50, 20), R(1242, 1301, 50, 20), R(1474, 1301, 50, 20), R(1706, 1282, 50, 20), R(82, 1688, 50, 20), R(314, 1707, 50, 20), R(546, 1707, 50, 20), R(778, 1707, 50, 20), R(1010, 1688, 50, 20), R(1242, 1688, 50, 20), R(1474, 1707, 50, 20), R(1706, 1707, 50, 20), R(82, 2112, 50, 20), R(314, 2112, 50, 20), R(546, 2112, 50, 20), R(778, 2093, 50, 20), R(1010, 2112, 50, 20), R(1242, 2112, 50, 20), R(1474, 2112, 50, 20), R(1706, 2093, 50, 20)], // + model names (chip and badges)
  director: [R(115, 220, 445, 18, 4), R(185, 386, 175, 22), R(425, 1195, 730, 24), R(825, 695, 310, 160, 3)], // "48 agents" x3; last = the empty player's icon and "No video loaded" text (smooth fill) (sub-line, chat title, greeting)
  edit: [R(121, 222, 510, 16, 4)], // "16 AI editing tools"
  avatar: [R(1802, 1042, 74, 12), R(957, 367, 80, 22, 3)], // + model names (chip)
  character: [R(1795, 1338, 90, 20), R(962, 436, 70, 22, 3), R(629, 1691, 50, 20), R(883, 1691, 50, 20), R(1137, 1691, 50, 20), R(1391, 1691, 50, 20), R(1644, 1691, 50, 20), R(122, 2112, 50, 20), R(376, 2112, 50, 20), R(629, 2093, 57, 20), R(883, 2112, 57, 20), R(1137, 2112, 57, 20), R(1391, 2112, 57, 20), R(1644, 2112, 57, 20)], // "20 examples" // + model names (chip and badges)
  influencer: [R(1215, 2295, 110, 50), R(883, 2386, 50, 20), R(1644, 2386, 50, 20)], // + model names (badges)
  'ai-vfx': [R(386, 589, 414, 34)], // "AI Effects 64 / Motion 47 / VFX 9"
  effects: [R(121, 272, 430, 16, 4), R(100, 414, 960, 26), R(1050, 496, 690, 20)], // "200+ effects", tab counts
  workbench: [R(70, 2044, 225, 44)], // "154 motion cards"
  templates: [R(153, 481, 665, 18), R(812, 378, 82, 24), R(95, 666, 190, 28)], // "60+ templates", "4+ Prompts", "Social Media 8"
  community: [R(95, 1620, 190, 22), R(95, 1652, 185, 28), R(95, 1937, 190, 28), R(95, 2220, 190, 28)], // "292 templates in 20 categories", per-category counts
  apps: [R(95, 2128, 110, 30), R(150, 1030, 215, 22), R(150, 1050, 290, 20), R(510, 1050, 100, 20), R(150, 1330, 80, 20), R(510, 1534, 215, 40)], // "20+ models", "16 tools", "15+ models", "200+ effects"
  storyboard: [],
  lipsync: [],
  'video-agent': [R(920, 1583, 145, 24), R(636, 1476, 198, 26, 3)], // "View Code examples 4" // + model names (chip)
};
