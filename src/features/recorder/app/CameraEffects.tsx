// Camera effects for the webcam view (browser studio addition; Recorder has none): background
// blur, virtual background and touch-up, run on-device (src/lib/recorder/effects.js) and recorded
// into the take. Recorder's own Mirror toggle stays a preview-only mirror.
import React, { useEffect, useRef, useState } from "react";
// @ts-expect-error JS module without types
import { BUILTIN_BACKGROUNDS, effectsSettings, getEyeSession, loadEffects, saveEffects, setEyeSession } from "../../../lib/recorder/effects.js";

export const EFFECTS_CHANGED_EVENT = "recorder:effects-changed";
/** The live state of the experimental eye adjustment, from the camera pipeline (detail: { text, state, reason, confidence } or null). */
export const EYE_STATUS_EVENT = "recorder:eye-status";
/** Hold to compare: detail true while the button is held (the preview shows the untouched camera; the recording never changes). */
export const EYE_COMPARE_EVENT = "recorder:eye-compare";

type Fx = { mode: "none" | "blur" | "background"; background: string; blur: number; touchUp: number; mirror: boolean; eyeStrength: number };

const chip = (on: boolean) =>
  `rounded-lg border px-2 py-1 text-xs ${on ? "border-[#d9ff00] text-[#d9ff00]" : "border-white/15 text-white/80 hover:text-white"}`;

export const CameraEffects: React.FC<{ disabled: boolean }> = ({ disabled }) => {
  const [open, setOpen] = useState(false);
  const [fx, setFx] = useState<Fx>(() => loadEffects());
  const fileRef = useRef<HTMLInputElement>(null);
  // Experimental eye adjustment: off by default, never saved as on, and asks first every time it is switched on.
  const [eyeOn, setEyeOn] = useState<boolean>(() => getEyeSession());
  const [asking, setAsking] = useState(false);
  const [eyeText, setEyeText] = useState("");
  useEffect(() => {
    const onStatus = (e: Event) => setEyeText((e as CustomEvent<{ text?: string } | null>).detail?.text ?? "");
    window.addEventListener(EYE_STATUS_EVENT, onStatus);
    return () => {
      window.removeEventListener(EYE_STATUS_EVENT, onStatus);
      window.dispatchEvent(new CustomEvent(EYE_COMPARE_EVENT, { detail: false }));
    };
  }, []);
  const setEye = (on: boolean) => {
    setEyeSession(on);
    setEyeOn(on);
    setAsking(false);
    setEyeText(on ? "Starting…" : "");
    window.dispatchEvent(new Event(EFFECTS_CHANGED_EVENT));
  };
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const change = (patch: Partial<Fx>) => {
    const next = effectsSettings({ ...fx, ...patch }) as Fx;
    setFx(next);
    saveEffects(next);
    // Sliders fire often: restart the camera once they settle.
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => window.dispatchEvent(new Event(EFFECTS_CHANGED_EVENT)), 250);
  };
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  const active = fx.mode !== "none" || fx.touchUp > 0 || eyeOn;
  const custom = fx.mode === "background" && !BUILTIN_BACKGROUNDS.some((b: { id: string }) => b.id === fx.background);
  return (
    <div className="relative" data-recorder="camera-effects">
      <button
        type="button"
        disabled={disabled}
        title="Background blur, virtual background and touch-up"
        className={`rounded-md px-2 py-1.5 text-sm disabled:opacity-50 ${active ? "text-[#d9ff00]" : "text-white/80 hover:text-white"}`}
        onClick={() => setOpen(!open)}
      >
        ✨
      </button>
      {eyeOn ? (
        <span role="status" data-recorder="eye-badge" className="ml-1 rounded-full border border-white/25 bg-black/60 px-2 py-0.5 text-[10px] text-white">
          Eye adjustment: experimental
        </span>
      ) : null}
      {open ? (
        <div className="absolute right-0 top-9 z-50 flex w-72 flex-col gap-2 rounded-xl border border-white/10 bg-[#141414] p-3 shadow-xl">
          <div className="flex flex-wrap gap-1.5">
            <button type="button" className={chip(fx.mode === "none")} onClick={() => change({ mode: "none" })}>None</button>
            <button type="button" className={chip(fx.mode === "blur")} onClick={() => change({ mode: "blur" })}>Blur</button>
            {BUILTIN_BACKGROUNDS.map((b: { id: string; label: string }) => (
              <button key={b.id} type="button" className={chip(fx.mode === "background" && fx.background === b.id)} onClick={() => change({ mode: "background", background: b.id })}>
                {b.label}
              </button>
            ))}
            <button type="button" className={chip(custom)} onClick={() => fileRef.current?.click()}>
              {custom ? "Your image ✓" : "Upload…"}
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              hidden
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                const r = new FileReader();
                r.onload = () => change({ mode: "background", background: String(r.result) });
                r.readAsDataURL(file);
              }}
            />
          </div>
          {fx.mode === "blur" ? (
            <label className="flex items-center gap-2 text-xs text-white/70">
              <span className="w-16">Blur</span>
              <input type="range" min={0} max={1} step={0.05} value={fx.blur} onChange={(e) => change({ blur: Number(e.target.value) })} className="flex-1" />
            </label>
          ) : null}
          <label className="flex items-center gap-2 text-xs text-white/70">
            <span className="w-16">Touch-up</span>
            <input type="range" min={0} max={1} step={0.05} value={fx.touchUp} onChange={(e) => change({ touchUp: Number(e.target.value) })} className="flex-1" />
          </label>
          {asking ? (
            <div role="alertdialog" aria-labelledby="eye-optin-title" data-recorder="eye-optin" className="flex flex-col gap-1.5 rounded-lg border border-amber-400/60 p-2 text-xs text-white/90">
              <b id="eye-optin-title">Eye contact correction (experimental)</b>
              <span>
                This alters how your eyes look in the recording. Experimental. Not available as automatic correction for large look-aways. Viewers may not be told unless you tell them.
              </span>
              <span className="text-[10px] text-white/50">
                Small adjustments only. Runs on your device with a face model (about 4 MB, downloaded once when you turn it on). Glasses and glare are not detected, so check the result before you send.
              </span>
              <div className="flex gap-1.5">
                <button type="button" className={chip(true)} onClick={() => setEye(true)}>I understand, turn it on</button>
                <button type="button" className={chip(false)} onClick={() => setAsking(false)}>Cancel</button>
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-1.5 rounded-lg border border-white/10 p-2" data-recorder="eye-panel">
              <label className="flex items-center gap-2 text-xs text-white/70">
                <input type="checkbox" disabled={disabled} checked={eyeOn} onChange={(e) => (e.target.checked ? setAsking(true) : setEye(false))} />
                <span>Eye contact correction (experimental, small adjustments only)</span>
              </label>
              {eyeOn ? (
                <>
                  <label className="flex items-center gap-2 text-xs text-white/70">
                    <span className="w-16">Strength</span>
                    <input type="range" disabled={disabled} min={0} max={1} step={0.05} value={fx.eyeStrength} onChange={(e) => change({ eyeStrength: Number(e.target.value) })} className="flex-1" />
                  </label>
                  <button
                    type="button"
                    disabled={disabled}
                    className={chip(false)}
                    title="Hold to see the camera as it is, without the adjustment"
                    onPointerDown={() => window.dispatchEvent(new CustomEvent(EYE_COMPARE_EVENT, { detail: true }))}
                    onPointerUp={() => window.dispatchEvent(new CustomEvent(EYE_COMPARE_EVENT, { detail: false }))}
                    onPointerLeave={() => window.dispatchEvent(new CustomEvent(EYE_COMPARE_EVENT, { detail: false }))}
                  >
                    Hold to see original
                  </button>
                  <span className="text-[11px] text-white/80" aria-live="polite" data-recorder="eye-status">{eyeText || "Starting…"}</span>
                </>
              ) : null}
              <span className="text-[10px] text-white/40">Experimental, small adjustments only. Never works on large look-aways. It is recorded into the take. Off every time you reopen the recorder.</span>
            </div>
          )}
          <span className="text-[10px] text-white/40">Runs on your device and is recorded into the take.</span>
        </div>
      ) : null}
    </div>
  );
};
