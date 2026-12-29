// The Search Console CSV reader lives once, in studio/gsc.js (the file the studio screen uses); this publishes it as globalThis.SmartGsc for the tests.
import { parseCsv, analyze } from '../../../studio/gsc.js';
globalThis.SmartGsc = { parseCsv, analyze };
