// Mount the browser Remotion Recorder studio into a DOM node (the app's studios are vanilla DOM).
import React from "react";
import { createRoot } from "react-dom/client";
import { RecorderStudio, type RecorderStudioProps } from "./studio/RecorderStudio";
// @ts-expect-error JS module without types
import { setEyeSession } from "../../lib/recorder/effects.js";

export const mountRecorderStudio = (container: HTMLElement, props: RecorderStudioProps = {}) => {
  // The experimental eye adjustment is opted into again every time the recorder opens: its session flag lives in a module,
  // so it is cleared here, when the studio opens and when it closes, and never survives from one recorder to the next.
  setEyeSession(false);
  const root = createRoot(container);
  root.render(<RecorderStudio {...props} />);
  return () => {
    root.unmount(); // the camera stream's cleanup stops the track, which releases the face model and the pipeline
    setEyeSession(false);
  };
};

/** Full-screen Recorder over the current page; resolves when it closes. */
export const openRecorderStudio = (props: Omit<RecorderStudioProps, "onClose"> = {}) => {
  const overlay = document.createElement("div");
  overlay.setAttribute("data-recorder-overlay", "");
  overlay.style.cssText = "position:fixed;inset:0;z-index:9990;background:#050505;display:flex;flex-direction:column;";
  document.body.appendChild(overlay);
  let unmount = () => {};
  const close = () => {
    unmount();
    overlay.remove();
  };
  unmount = mountRecorderStudio(overlay, {
    ...props,
    onClose: close,
    onUseVideo: props.onUseVideo
      ? (v) => {
          props.onUseVideo?.(v);
          close();
        }
      : undefined,
  });
  return close;
};
