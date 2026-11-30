/* global process */
// Shared settings for the Retarget demo scripts. Override with environment variables.
import os from 'node:os';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

/**
 * Playwright itself. Normally the repo's own `playwright` package. Set PLAYWRIGHT_MODULE to another install
 * (e.g. `$(npm root -g)/playwright`) when the repo's version needs browser builds that are not installed here.
 */
const pw = process.env.PLAYWRIGHT_MODULE
  ? createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE)
  : await import('playwright');
export const { chromium } = pw;

/** Work directory (login session, recordings). Keep it OUTSIDE the repo: state.json is a live login. */
export const workDir = (arg) => arg || process.env.RETARGET_DEMO_DIR || path.join(os.tmpdir(), 'retarget-demo');

/** The video that gets published. Default: a photoreal (AI-generated) fashion commercial that is already in the repo. */
export const VIDEO = path.resolve(
  process.env.RETARGET_DEMO_VIDEO
    || path.join(repoRoot, 'public/media/promptfeed/videos/2783_premium-photorealistic-fashion-commercial-and-behind-the-sce.mp4'),
);

/** Title the video is published under (cleanup.mjs finds it by this exact text). */
export const TITLE = process.env.RETARGET_DEMO_TITLE || 'Fashion Commercial Demo';

/**
 * Sections on the real cuts of the default video, each mapped to a Retarget interest.
 * `type` is one of: product | service | offer | topic | pricing | cta.
 * Note: with a single viewing session only a `pricing` section produces a recommended follow-up (the others need 2+ sessions
 * or a score of 60+, see src/lib/editor/projectLibrary/retarget/recommendations.js).
 * Override with RETARGET_DEMO_SECTIONS='[{"at":"0:00","title":"Intro","type":"topic","label":"Intro"}, ...]'.
 */
export const SECTIONS = process.env.RETARGET_DEMO_SECTIONS
  ? JSON.parse(process.env.RETARGET_DEMO_SECTIONS)
  : [
    { at: '0:00', title: 'The red dress', type: 'product', label: 'Red satin dress' },
    { at: '0:09', title: 'Behind the scenes', type: 'service', label: 'Hair and makeup' },
    { at: '0:22', title: 'The full look', type: 'topic', label: 'Studio styling' },
    { at: '0:40', title: 'Shop the look', type: 'pricing', label: 'Shop the look' },
  ];

/**
 * High-interest alert threshold the demo sets before the viewing (the account default is 60). One fully watched mapped section
 * scores 20, so 20 lets a single real viewing raise a real alert. It is an account-wide setting: cleanup.mjs restores it.
 */
export const ALERT_THRESHOLD = Number(process.env.RETARGET_DEMO_ALERT_THRESHOLD || 20);

/** Text for the "Sections" box: one "m:ss Title" per line. */
export const sectionsText = () => SECTIONS.map((s) => `${s.at} ${s.title}`).join('\n');

/** Length of a media file in seconds (needs ffprobe on the PATH). */
export const durationSeconds = (file) => Number(execFileSync('ffprobe', [
  '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file,
]).toString().trim());

/**
 * The "before Retarget" recordings (record-before.mjs). Production names the test items after these, and cleanup-before.mjs finds them by the same names.
 * `libraryUrl` is a finished https video the Library item points at, hosted on the site itself. Use a video no earlier run retargeted: retargeting the same one twice fails.
 */
export const BEFORE = {
  projectTitle: process.env.RETARGET_BEFORE_PROJECT || 'Fashion shoot scenes',
  publishedCard: process.env.RETARGET_BEFORE_CARD || 'Fashion shoot scenes \u2014 Timeline 1',
  libraryPrompt: process.env.RETARGET_BEFORE_LIBRARY_PROMPT || 'Campfire trout cooking sequence',
  // Sections typed for that 30-second video (a Library video is one clip, so it has no scenes to map).
  librarySections: process.env.RETARGET_BEFORE_LIBRARY_SECTIONS || '0:00 By the river\n0:10 Building the fire\n0:20 Cooking the trout',
  pageVideo: process.env.RETARGET_BEFORE_PAGE_VIDEO || 'Studio look',
  libraryUrl: process.env.RETARGET_BEFORE_LIBRARY_URL
    || 'https://smartvid.app/media/promptfeed/videos/2777_pov-river-to-campfire-trout-cooking-sequence-30s-video.mp4',
};
