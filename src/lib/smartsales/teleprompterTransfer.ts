// "Transfer Script to Teleprompter": hands a script to the Video Outreach recorder's EXISTING teleprompter. No new teleprompter is built.
//
// The recorder keeps its settings in localStorage under TELEPROMPTER_KEY (apps/video-outreach/src/lib/recorder/teleprompter.js:
// loadTeleprompter / saveTeleprompter, the same store the recorder modal and the full Recorder view read when they open). This writes
// the script into that store and turns the prompter on, keeping the customer's own speed, font size and follow-voice choices. It also
// puts the same text in the approved-pitch slot (smartsalesHandoff.js) so Video Outreach's Script card offers it as well.
// Nothing is recorded, sent or uploaded.
import { loadTeleprompter, saveTeleprompter, teleprompterSettings, TELEPROMPTER_KEY } from '../../../apps/video-outreach/src/lib/recorder/teleprompter.js';
import { savePitch } from '../smartsalesHandoff.js';

export const VIDEO_OUTREACH_ROUTE = '/studio/video-outreach';
export { TELEPROMPTER_KEY };

export interface TransferResult { ok: boolean; truncated: boolean; chars: number; route: string }

export function transferScriptToTeleprompter(
  script: string,
  meta: { businessName?: string; businessId?: string; industryId?: string } = {},
): TransferResult {
  const clean = typeof script === 'string' ? script.replace(/\r\n/g, '\n').trim() : '';
  if (!clean) return { ok: false, truncated: false, chars: 0, route: VIDEO_OUTREACH_ROUTE };
  const next = teleprompterSettings({ ...loadTeleprompter(), script: clean, on: true }) as { script: string };
  saveTeleprompter(next);
  savePitch({ text: clean, source: 'smartsales-pitch', ...meta });
  return { ok: true, truncated: next.script.length < clean.length, chars: next.script.length, route: VIDEO_OUTREACH_ROUTE };
}
