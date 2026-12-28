// Every one-file site design (siteDesigns/NN-name.js, default export = a template object), in file-name order.
// Static imports, not import.meta.glob: the video-pages Netlify function is bundled by esbuild, which has no glob, and it must know every design
// id (sanitizeConfig resets an unknown template to the default). designRegistry.test.js fails when a file in this folder is not listed here.
import d01 from './06-mono.js';
import d02 from './07-poster.js';
import d03 from './08-local.js';
import d04 from './09-enterprise.js';
import d05 from './10-neon.js';

export const SITE_DESIGNS = [d01, d02, d03, d04, d05].filter(Boolean);
