// Debounced autosave with a visible status and a bounded retry. It never overlaps two saves: a change made
// while a save is running is saved right after it. The caller supplies run(), which does the actual save.
//
// Statuses reported to onStatus: 'idle' | 'pending' | 'saving' | 'saved' | 'retrying' | 'failed'.
export const AUTOSAVE_DELAY_MS = 2500;
export const AUTOSAVE_RETRY_MS = [4000, 12000, 30000];

export function createAutosave({
  run,
  onStatus = () => {},
  delay = AUTOSAVE_DELAY_MS,
  retryDelays = AUTOSAVE_RETRY_MS,
  setTimer = (fn, ms) => setTimeout(fn, ms),
  clearTimer = (t) => clearTimeout(t),
} = {}) {
  let timer = null;
  let running = false;
  let again = false;
  let failures = 0;
  let stopped = false;

  const clear = () => { if (timer != null) { clearTimer(timer); timer = null; } };

  const fire = async () => {
    timer = null;
    if (stopped) return;
    if (running) { again = true; return; }
    running = true;
    onStatus('saving');
    let ok;
    try { ok = (await run()) !== false; } catch { ok = false; }
    running = false;
    if (stopped) return;
    if (ok) {
      failures = 0;
      if (again) { again = false; onStatus('pending'); timer = setTimer(fire, delay); } else onStatus('saved');
      return;
    }
    again = false;
    if (failures < retryDelays.length) {
      onStatus('retrying');
      timer = setTimer(fire, retryDelays[failures]);
      failures += 1;
    } else {
      onStatus('failed');
    }
  };

  return {
    // A change was made: (re)start the quiet-period timer.
    schedule() {
      if (stopped) return;
      failures = 0;
      if (running) { again = true; return; }
      clear();
      onStatus('pending');
      timer = setTimer(fire, delay);
    },
    // Save now (used before leaving the page, or by a "Retry" click).
    async flush() {
      if (stopped) return;
      clear();
      failures = 0;
      await fire();
    },
    cancel() { clear(); again = false; },
    stop() { stopped = true; clear(); },
    get busy() { return running; },
  };
}
