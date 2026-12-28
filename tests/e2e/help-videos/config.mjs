/* global process */
// Shared settings for the help-video scripts (setup.mjs, record.mjs, cleanup.mjs). Override with environment variables.
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
// Playwright: PLAYWRIGHT_MODULE if set, else the repo's own package, else whatever `require('playwright')` finds (NODE_PATH, global install).
const pw = process.env.PLAYWRIGHT_MODULE
  ? createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE)
  : await import('playwright').catch(() => createRequire(path.join(repoRoot, 'package.json'))('playwright'));
export const { chromium } = pw;

/** Work directory: the QA login (state.json), setup.json, narration/, out/. Keep it OUTSIDE the repo: state.json is a live login. */
export const dir = process.env.HELPVIDS_DIR || '/tmp/claude-0/s/047907950628/scratchpad/helpvids';
export const out = `${dir}/out`;
export const SITE = 'https://smartvid.app';

/** The test video (same default video as retarget-demo scene 01). */
export const VIDEO = path.resolve(process.env.HELPVIDS_VIDEO
  || path.join(repoRoot, 'public/media/promptfeed/videos/2783_premium-photorealistic-fashion-commercial-and-behind-the-sce.mp4'));
export const TITLE = process.env.HELPVIDS_TITLE || 'Help Video Demo';
/** The timeline project that holds the published video (cleanup deletes it by this name). */
export const PROJECT = TITLE;

/** Three scenes (two Blade cuts) of the default video, each mapped to a Retarget interest, like retarget-demo / record-before. */
export const SECTIONS = [
  { label: 'Red satin dress', type: 'product' },
  { label: 'Hair and makeup', type: 'service' },
  { label: 'Shop the look', type: 'pricing' },
];
/** The first 24 seconds of the video, cut once into <dir>/inputs (the editor names each scene after the file). */
export const CLIP_FILE = `${dir}/inputs/Fashion shoot.mp4`;

/** Sample contacts (CSV import) and sample leads. Only example.com addresses. */
export const CONTACTS = [
  ['Alex Rivera', 'alex.rivera@example.com', 'Rivera Studio'],
  ['Jamie Lee', 'jamie.lee@example.com', 'Lee & Co'],
  ['Sam Patel', 'sam.patel@example.com', 'Patel Design'],
];
/** A second small CSV, imported live on camera in the Contacts chapter (the first is already in the test browser). */
export const CONTACTS_B = [
  ['Morgan Chen', 'morgan.chen@example.com', 'Chen Media'],
  ['Taylor Brooks', 'taylor.brooks@example.com', 'Brooks Events'],
];
/**
 * Signed-out viewing sessions on the public page. The first three each leave a lead (the List Builder gate asks for an email);
 * the rest reuse an address (a repeat sign-up is stored once) so Analytics has 7 sessions: heatmaps need at least 5.
 * `q` is the tracked-link query, `watch` is seconds of playback.
 */
const MOBILE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1' };
const TABLET = { viewport: { width: 820, height: 1180 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, userAgent: 'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1' };
const DESKTOP = { viewport: { width: 1280, height: 800 } };
export const VIEWERS = [
  { email: 'casey.morgan@example.com', q: '?utm_source=email&utm_medium=email&utm_campaign=spring-sale', device: DESKTOP, watch: 26 },
  { email: 'riley.kim@example.com', q: '', device: DESKTOP, watch: 12 },
  { email: 'jordan.ellis@example.com', q: '?utm_source=social&utm_medium=social&utm_campaign=launch-week', device: MOBILE, watch: 20 },
  { email: 'casey.morgan@example.com', q: '?utm_source=email&utm_medium=email&utm_campaign=spring-sale', device: DESKTOP, watch: 9 },
  { email: 'riley.kim@example.com', q: '?utm_source=newsletter&utm_medium=email&utm_campaign=may-news', device: TABLET, watch: 18 },
  { email: 'jordan.ellis@example.com', q: '?utm_source=social&utm_medium=social&utm_campaign=launch-week', device: MOBILE, watch: 25 },
  { email: 'casey.morgan@example.com', q: '', device: DESKTOP, watch: 26 },
];
export const contactsCsv = (rows = CONTACTS) => 'Name,Email,Company\n' + rows.map((c) => c.join(',')).join('\n') + '\n';
