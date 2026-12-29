// The server (Excel export, marketing package) and its tests read the ROI formula as globalThis.SmartRoi. The formula itself lives once, in
// studio/roi.js (the same file the studio screen uses); this only publishes it under the old name.
import { roi, DEFAULTS } from '../../../studio/roi.js';
globalThis.SmartRoi = { roi, DEFAULTS };
