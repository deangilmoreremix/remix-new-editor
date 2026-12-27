/** Speed, quality and Picture-in-Picture under a page video (VP-067, VP-068). Real <select> and <button>: keyboard and screen reader friendly. */
import { PLAYBACK_RATES, qualityOptions } from './playerControls.js';

export function PlayerControls({ speed, rate, onRate, qualities = [], quality = 0, onQuality, pip, onPip }) {
  const q = qualityOptions(qualities);
  if (!speed && !pip && !q.length) return null;
  return (
    <div className="pk-vctl" role="group" aria-label="Video controls" data-player-controls>
      {speed ? (
        <label className="pk-vctl-speed"><span>Speed</span>
          <select value={String(rate)} onChange={(e) => onRate(Number(e.target.value))}>{PLAYBACK_RATES.map((r) => <option key={r} value={String(r)}>{`${r}\u00d7`}</option>)}</select>
        </label>
      ) : null}
      {q.length ? (
        <label className="pk-vctl-quality"><span>Quality</span>
          <select value={String(quality)} onChange={(e) => onQuality?.(Number(e.target.value))}>{q.map((o) => <option key={o.index} value={String(o.index)}>{o.label}</option>)}</select>
        </label>
      ) : null}
      {pip ? <button type="button" className="pk-vctl-pip" onClick={onPip}>Picture in picture</button> : null}
    </div>
  );
}
