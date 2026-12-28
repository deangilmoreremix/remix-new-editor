// src/lib/recorder/presenterAssist.js
//
// The recorder's optional presenter help: short hints while you set up and record (face out of the picture, head
// tilted, camera too low, a hand cut off), and hand-gesture controls. Both are off until switched on, both run on
// this device (MediaPipe models), and neither sends or stores a frame.
//
// `createPresenterAssist` joins the pieces (live loop → hints and gestures → recorder actions). The recorder is passed
// in as plain functions, so this is tested without a camera or a model.
import { startLiveLoop, createHintTracker, interpret } from '../outreach/liveCoach.js';
import { mainFace } from '../outreach/faceCoach.js';
import { createGestureController, normaliseSettings, loadSettings } from '../outreach/gestureControls.js';

const COACH_KEY = 'recorder-live-coach';
export const loadCoach = (storage = globalThis.localStorage) => { try { return storage?.getItem(COACH_KEY) === '1'; } catch { return false; } };
export const saveCoach = (on, storage = globalThis.localStorage) => { try { storage?.setItem(COACH_KEY, on ? '1' : '0'); } catch { /* private window */ } };

/** When may each gesture action run? A gesture only acts where it makes sense, whatever the person's mapping. */
export function canRunAction(action, { phase, prompterOn = false } = {}) {
  switch (action) {
    case 'pause': return phase === 'recording' || phase === 'paused';
    case 'stop': return phase === 'recording' || phase === 'paused';
    case 'markGood':
    case 'markEdit': return phase === 'recording';
    case 'countdown': return phase === 'setup';
    case 'nextLine': return !!prompterOn && (phase === 'recording' || phase === 'setup' || phase === 'paused');
    default: return false;
  }
}

/**
 * @param {object} o
 * @param {()=>HTMLVideoElement|null} o.getVideo         the live preview
 * @param {()=>('setup'|'countdown'|'recording'|'paused'|'review')} o.getPhase
 * @param {()=>boolean} [o.prompterOn]
 * @param {()=>number} [o.takeSeconds]                   seconds recorded so far (for marks)
 * @param {{ pause:()=>void, resume:()=>void, stop:()=>void, countdown:()=>void, nextLine:()=>void, mark:(kind:'good'|'edit', seconds:number)=>void }} o.actions
 * @param {(hints:{id:string,text:string}[])=>void} [o.onHints]
 * @param {(p:{gesture:string|null,action:string|null,fraction:number})=>void} [o.onProgress]
 * @param {(e:{action:string,gesture:string})=>void} [o.onAction]
 * @param {(err:Error)=>void} [o.onError]
 * @param {any} o.vision
 * @param {()=>boolean} o.coachOn
 * @param {()=>ReturnType<typeof loadSettings>} o.gestureSettings
 * @param {{ on:()=>boolean, onReading:(face:any|null, now:number, phase:string)=>void, onStop?:()=>void }} [o.gaze]
 *        the eye-contact coach (VO-08, `outreach/gazeCoach.js`): it shares the one face reading, never a second model or loop
 */
export function createPresenterAssist({ getVideo, getPhase, prompterOn = () => false, takeSeconds = () => 0, actions, onHints, onProgress, onAction, onError, vision, coachOn, gestureSettings, gaze = null, loop = startLiveLoop, clock = () => performance.now() }) {
  let handle = null; let lastFaceAt = null; let gestureCfg = null; let controller = null;
  const tracker = createHintTracker();

  const run = (action, gesture) => {
    const phase = getPhase();
    if (action === 'pause') { if (phase === 'paused') actions.resume?.(); else actions.pause?.(); }
    else if (action === 'stop') actions.stop?.();
    else if (action === 'countdown') actions.countdown?.();
    else if (action === 'nextLine') actions.nextLine?.();
    else if (action === 'markGood') actions.mark?.('good', takeSeconds());
    else if (action === 'markEdit') actions.mark?.('edit', takeSeconds());
    onAction?.({ action, gesture });
  };

  const wanted = () => {
    const coach = !!coachOn(); const g = normaliseSettings(gestureSettings()).on; const eyes = !!gaze?.on();
    return { coach, gestures: g, eyes, kinds: [(coach || eyes) && 'face', g && 'gesture'].filter(Boolean) };
  };

  function stop() {
    handle?.stop(); handle = null; lastFaceAt = null; tracker.clear(); controller?.reset(); controller = null;
    onHints?.([]); onProgress?.({ gesture: null, action: null, fraction: 0 });
    gaze?.onStop?.();
  }

  /** (Re)start according to what is switched on now. Safe to call again after a setting changes. */
  function sync() {
    const w = wanted();
    stop();
    if (!w.kinds.length) return false;
    gestureCfg = normaliseSettings(gestureSettings());
    controller = createGestureController(gestureCfg, { canRun: (action) => canRunAction(action, { phase: getPhase(), prompterOn: prompterOn() }), onAction: (e) => run(e.action, e.gesture), onProgress });
    handle = loop({
      video: getVideo, vision, kinds: w.kinds,
      onError: (err) => { stop(); onError?.(err); },
      onReading: (r) => {
        const phase = getPhase();
        if (phase === 'review' || phase === 'countdown') { onHints?.([]); return; }
        const now = r.now ?? clock();
        if (w.eyes) gaze.onReading(mainFace(r), now, phase);
        const { hints, hasFace, gesture } = interpret(r, { lastFaceAt, now });
        if (hasFace) lastFaceAt = now; else if (lastFaceAt === null) lastFaceAt = now;
        if (w.coach) onHints?.(tracker.update(hints, now));
        if (w.gestures) controller?.update(gesture?.name || null, gesture?.score || 0, now);
      },
    });
    return true;
  }

  return { sync, stop, running: () => !!handle };
}
