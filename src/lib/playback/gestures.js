/**
 * Touch gesture logic kept free of the DOM: classifies taps on the picture.
 * Double-tap on the left third rewinds, on the right third advances; anything
 * else is a plain tap. Moves, long presses and multi-finger gestures are not taps.
 */
export const DOUBLE_TAP_MS = 300;
export const TAP_MAX_MS = 350;
export const TAP_MOVE_PX = 12;

export const zoneFor = (x, left, width) => {
  if (!width) return 'center';
  const r = (x - left) / width;
  return r < 1 / 3 ? 'left' : r > 2 / 3 ? 'right' : 'center';
};

/**
 * Feed pointer lifecycle events; get back what the gesture means.
 * `now` is injectable for tests.
 */
export function createTapDetector({ now = () => Date.now() } = {}) {
  let down = null;
  let last = null; // { time, zone }
  let multi = false;
  return {
    pointerDown(e, rect) {
      if (down) { multi = true; return; } // second finger: pinch/zoom, not a tap
      multi = false;
      down = { x: e.clientX, y: e.clientY, time: now(), zone: zoneFor(e.clientX, rect.left, rect.width) };
    },
    /** @returns {null | { type: 'tap'|'double', zone: 'left'|'center'|'right' }} */
    pointerUp(e) {
      const d = down; down = null;
      if (!d) return null;
      if (multi) { if (!down) multi = false; return null; }
      const t = now();
      const moved = Math.hypot(e.clientX - d.x, e.clientY - d.y) > TAP_MOVE_PX;
      if (moved || t - d.time > TAP_MAX_MS) { last = null; return null; }
      if (last && t - last.time <= DOUBLE_TAP_MS && last.zone === d.zone) {
        last = null;
        return { type: 'double', zone: d.zone };
      }
      last = { time: t, zone: d.zone };
      return { type: 'tap', zone: d.zone };
    },
    cancel() { down = null; multi = false; },
  };
}
